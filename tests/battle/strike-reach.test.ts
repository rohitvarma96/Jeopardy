import { describe, expect, test } from '@jest/globals';

import { actorPosition } from '../../src/components/battle/combatGeometry';
import { limbTip, stageFrame, strikeLimb, strikeReach } from '../../src/components/battle/choreography';
import { commandDuration, MELEE_BEATS, type StageCommand } from '../../src/components/battle/moves';
import { buildStrikeMesh, strikeVertices } from '../../src/components/fighters/combat/melee-rig';
import { deformPaintedMesh, swingLeg } from '../../src/components/fighters/combat/painted-mesh';
import { FIGHTERS } from '../../src/data/fighters';
import { ARENAS, paintedMeshFor, rivalChest, toScreen, triangleDistortion } from './stage-measure';

const ids = FIGHTERS.map((fighter) => fighter.id);

describe('a strike visibly connects', () => {
  test.each(['punch', 'kick'] as const)('%s reaches the rival chest at contact, for all 36 pairings in three arenas', (move) => {
    const misses: string[] = [];
    for (const geometry of ARENAS) {
      for (const attacker of ids) for (const target of ids) {
        const position = actorPosition('player', geometry), rival = actorPosition('opponent', geometry);
        const mesh = paintedMeshFor(attacker);
        const reach = strikeReach(attacker, mesh, paintedMeshFor(target), Math.abs(rival.x - position.x) / position.scale);
        const frame = stageFrame(attacker, [{ action: move, atMs: 0 }], MELEE_BEATS[move].contact, 0, { reach, scale: position.scale }, true);
        const tip = toScreen('player', geometry, limbTip(mesh, frame, strikeLimb(move)));
        const chest = rivalChest(target, 'opponent', geometry);
        if (Math.abs(chest.x - tip.x) > 6) misses.push(`${geometry.width}x${geometry.height} ${attacker}->${target}: ${(chest.x - tip.x).toFixed(0)} px short`);
      }
    }
    expect(misses).toEqual([]);
  });
});

/** Every action a painting performs on the arena, as the side's only command. */
const ACTIONS: StageCommand[] = [
  { action: 'punch', atMs: 0 }, { action: 'kick', atMs: 0 }, { action: 'signature', atMs: 0 }, { action: 'finisher', atMs: 0 },
  { action: 'block', atMs: 0 }, { action: 'knockback', atMs: 0, hold: 90, power: 1 }, { action: 'fizzle', atMs: 0 },
];
/** The worst local stretch any triangle may show along any direction. */
export const STRETCH_CAP = 2.2;

describe('the paintings never tear', () => {
  test.each(ids)('%s folds no triangle and stretches none past the cap in any action, at every 16 ms frame', (id) => {
    const mesh = paintedMeshFor(id), worst: string[] = [];
    const layers = buildStrikeMesh(id, mesh);
    const packed = { ...mesh, indices: layers.indices, bind: layers.vertices.map(v => mesh.bind[v.source]) };
    const context = { reach: { punch: 180, kick: 180 }, scale: .44 };
    for (const command of ACTIONS) {
      for (let time = 0; time <= commandDuration(id, command) + 200; time += 16) {
        const frame = stageFrame(id, [command], time, time * 3, context, true);
        const base = deformPaintedMesh(mesh, frame.pose);
        const { folded, stretch } = frame.melee
          ? triangleDistortion(packed, strikeVertices(mesh, layers, frame, base))
          : triangleDistortion(mesh, base);
        if (folded > 0 || stretch > STRETCH_CAP) worst.push(`${command.action} ${time} ms: ${folded} folded, ${stretch.toFixed(2)}x`);
      }
    }
    for (let idle = 0; idle < 12000; idle += 400) {
      const { folded, stretch } = triangleDistortion(mesh, deformPaintedMesh(mesh, stageFrame(id, [], 0, idle, context, true).pose));
      if (folded > 0 || stretch > STRETCH_CAP) worst.push(`idle ${idle} ms: ${folded} folded, ${stretch.toFixed(2)}x`);
    }
    expect(worst.slice(0, 12)).toEqual([]);
  });
});

describe('articulated strikes', () => {
  const sample = (id: typeof ids[number], action: 'punch' | 'kick') => {
    const mesh = paintedMeshFor(id);
    const context = { reach: strikeReach(id, mesh, mesh, 326), scale: .44 };
    return (time: number) => {
      const frame = stageFrame(id, [{ action, atMs: 0 }], time, 0, context, true);
      return {
        shoulder: limbTip(mesh, frame, 'frontArm', 0), fist: limbTip(mesh, frame, 'frontHand'),
        knee: limbTip(mesh, frame, 'frontThigh'), foot: limbTip(mesh, frame, 'frontFoot'),
        support: limbTip(mesh, frame, 'backFoot'),
      };
    };
  };

  test.each(ids)('%s steps before the punch, extends from the shoulder and holds both feet through contact', id => {
    const pose = sample(id, 'punch'), windup = pose(150), plant = pose(260), hit = pose(MELEE_BEATS.punch.contact);
    expect(hit.fist.x - hit.shoulder.x).toBeGreaterThan(windup.fist.x - windup.shoulder.x + 70);
    expect(plant.foot.x).toBeGreaterThan(windup.foot.x + 20);
    expect(plant.foot.x).toBeCloseTo(hit.foot.x);
    expect(plant.foot.y).toBeCloseTo(hit.foot.y);
    expect(windup.support.x).toBeCloseTo(hit.support.x);
    expect(windup.support.y).toBeCloseTo(hit.support.y);
  });

  test.each(ids)('%s keeps the punch stance compact without lengthening either leg', id => {
    const mesh = paintedMeshFor(id);
    const context = { reach: strikeReach(id, mesh, mesh, 326), scale: .44 };
    const at = (time: number) => {
      const frame = stageFrame(id, [{ action: 'punch', atMs: 0 }], time, 0, context, true);
      const length = (side: 'front' | 'back') => {
        const hip = limbTip(mesh, frame, `${side}Thigh`, 0);
        const knee = limbTip(mesh, frame, `${side}Thigh`);
        const ankle = limbTip(mesh, frame, `${side}Shin`);
        return Math.hypot(knee.x - hip.x, knee.y - hip.y) + Math.hypot(ankle.x - knee.x, ankle.y - knee.y);
      };
      const width = limbTip(mesh, frame, 'frontFoot').x - limbTip(mesh, frame, 'backFoot').x;
      return { width, front: length('front'), back: length('back') };
    };
    const rest = at(0);
    for (let time = 16; time <= MELEE_BEATS.punch.bodyEnd; time += 16) {
      const pose = at(time);
      expect(pose.width).toBeLessThanOrEqual(rest.width + 65);
      expect(pose.front).toBeLessThanOrEqual(rest.front * 1.02);
      expect(pose.back).toBeLessThanOrEqual(rest.back * 1.02);
    }
  });

  test.each(ids)('%s lifts the knee, snaps the shin out, then folds it again before landing', id => {
    const pose = sample(id, 'kick'), hit = pose(MELEE_BEATS.kick.contact);
    for (const folded of [pose(300), pose(610)]) {
      expect(folded.foot.y).toBeGreaterThan(folded.knee.y + 65);
      expect(folded.knee.y).toBeLessThan(hit.knee.y + 25);
      expect(hit.foot.x - hit.knee.x).toBeGreaterThan(folded.foot.x - folded.knee.x + 65);
      expect(folded.support.x).toBeCloseTo(hit.support.x);
      expect(folded.support.y).toBeCloseTo(hit.support.y);
    }
  });
});

describe('a kick lifts the leg, not the whole body', () => {
  const context = { reach: { punch: 180, kick: 180 }, scale: .44 };

  test.each(ids)('%s lands the kick with the body upright and the leg near level', (id) => {
    const mesh = paintedMeshFor(id);
    const frame = stageFrame(id, [{ action: 'kick', atMs: 0 }], MELEE_BEATS.kick.contact, 0, context, true);
    const hip = limbTip(mesh, frame, 'frontThigh', 0), foot = limbTip(mesh, frame, 'frontFoot');
    // The leg's angle from hanging straight down: 0 hanging, 90 level with the hip.
    const lifted = Math.atan2(foot.x - hip.x, foot.y - hip.y) * 180 / Math.PI;
    expect(Math.abs(frame.body.tilt)).toBeLessThanOrEqual(.2);
    expect(lifted).toBeGreaterThanOrEqual(75);
  });

  test.each(ids)('%s: the body and leg layers draw every triangle once, and the leg sits on the painting when still', (id) => {
    const mesh = paintedMeshFor(id);
    const triangles = (indices: readonly number[], vertex: (index: number) => number) => {
      const keys: string[] = [];
      for (let index = 0; index < indices.length; index += 3) keys.push([0, 1, 2].map((corner) => vertex(indices[index + corner])).join(','));
      return keys;
    };
    const layered = [...triangles(mesh.body, (index) => index), ...triangles(mesh.leg.indices, (index) => mesh.leg.vertices[index])];
    expect(mesh.leg.indices.length).toBeGreaterThan(0);
    if (mesh.sleeve) {
      // Fingertips near the thigh must never be left behind or painted on the kicking leg.
      const { arm, rest } = mesh.sleeve;
      expect(arm.length).toBeGreaterThan(0);
      expect(triangles([...rest, ...arm], index => index).sort()).toEqual(triangles(mesh.body, index => index).sort());
    }
    expect(layered.sort()).toEqual(triangles(mesh.indices, (index) => index).sort());
    const vertices = deformPaintedMesh(mesh, mesh.rest);
    expect(swingLeg(mesh, mesh.rest, vertices, 0)).toEqual(mesh.leg.vertices.map((index) => vertices[index]));
  });

  test.each(['shadow', 'titan'] as const)('%s lifts the forearm to strike and settles it after the punch', id => {
    const mesh = paintedMeshFor(id);
    expect(mesh.sleeve).toBeDefined();
    const frameAt = (time: number) => stageFrame(id, [{ action: 'punch', atMs: 0 }], time, 0, context, true);
    const contact = frameAt(MELEE_BEATS.punch.contact);
    const hand = limbTip(mesh, contact, 'frontHand');
    const hanging = limbTip(mesh, { ...contact, elbowTurn: 0 }, 'frontHand');
    expect(hand.y).toBeLessThan(hanging.y - 40);
    expect(frameAt(MELEE_BEATS.punch.bodyEnd).elbowTurn).toBe(0);
  });

  test.each(ids)('%s swings the leg only in a kick', (id) => {
    for (const command of ACTIONS.filter((entry) => entry.action !== 'kick')) {
      for (let time = 0; time <= commandDuration(id, command); time += 16) {
        expect(stageFrame(id, [command], time, time, context, true).swing).toBe(0);
      }
    }
  });
});

describe('reduced motion', () => {
  test.each(ids)('%s shows every move settled: the plain stance, no travel, no flash', (id) => {
    const context = { reach: { punch: 180, kick: 180 }, scale: .44 };
    const still = stageFrame(id, [], 0, 0, context, false);
    for (const command of ACTIONS) for (const time of [0, 200, 400, 900]) {
      expect(stageFrame(id, [command], time, time, context, false)).toEqual(still);
    }
    expect(still.body).toEqual({ travel: 0, lift: 0, tilt: 0, lean: 0, squash: 0 });
    expect(still.flash).toBe(0);
  });
});
