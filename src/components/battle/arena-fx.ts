import type { SkCanvas } from '@shopify/react-native-skia';

import type { FighterId } from '../../game/types/fighter';
import { dot, easeOut, ELEMENT, ellipse, glow, line, rand, shape, span } from '../world/attack-fx';
import { FEET } from './choreography';
import type { CombatCue } from './combatFeedback';

type Point = { x: number; y: number };
const TAU = Math.PI * 2;
const GUARD = { color: '#71DBFF', core: '#E4FCFF', deep: '#2868C3' };

function polar(center: Point, radius: number, angle: number): Point {
  'worklet';
  return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
}

/** An asymmetric ink stroke. Its broad end stays at the source as the point pulls away. */
function streak(canvas: SkCanvas, from: Point, to: Point, width: number, color: string, opacity: number) {
  'worklet';
  const length = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y));
  const dx = (to.y - from.y) * width / length, dy = (from.x - to.x) * width / length;
  shape(canvas, [{ x: from.x + dx, y: from.y + dy }, to, { x: from.x - dx, y: from.y - dy }], color, opacity);
}

/** A ground reflection, two spreading pressure rings and a short ballistic spray of grit. */
function skid(canvas: SkCanvas, x: number, age: number, direction: number, size: number, color: string) {
  'worklet';
  const p = span(age, 0, 310);
  if (p <= 0 || p >= 1) return;
  const opacity = (1 - p) * (1 - p), distance = size * easeOut(p);
  const y = FEET.y - 3;
  ellipse(canvas, x, y, size * .76, 9, color, opacity * .7, 6);
  ellipse(canvas, x, y, distance, distance * .12, color, opacity, 0, 3);
  ellipse(canvas, x, y, distance * .72, distance * .08, '#FFEEDA', opacity * .85, 0, 1.4);
  for (let i = 0; i < 9; i++) {
    const speed = .25 + rand(i, 7);
    const at = { x: x + direction * speed * distance, y: y - size * (.18 + rand(i, 23)) * p * (1 - p) };
    streak(canvas, at, { x: at.x + direction * (8 + speed * 27), y: at.y - 10 + 23 * p },
      1.4 + speed, i % 3 ? color : '#FFF6DC', 1 - p);
  }
}

/** Behind the caster, each element traces a different silhouette as power builds. */
function charge(canvas: SkCanvas, fighter: FighterId, time: number, contact: number, full: boolean) {
  'worklet';
  const { color, core, deep } = ELEMENT[fighter];
  const gather = easeOut(span(time, 0, contact * .62));
  const release = easeOut(span(time, contact * .8, contact + 95));
  const alpha = gather * (1 - release) * (full ? 1 : .65);
  if (alpha <= .01) return;
  const center = { x: FEET.x, y: FEET.y - 260 };
  const radius = (full ? 202 : 161) * (.58 + .42 * gather - .3 * release);
  glow(canvas, center.x, center.y, radius * .86, deep, .58 * alpha);
  ellipse(canvas, center.x, FEET.y, radius, 14, color, alpha * .65, 9);
  ellipse(canvas, center.x, FEET.y, radius * .88, 12, core, alpha * .75, 0, 2);
  const count = { arcane: 5, shadow: 3, sylva: 9, titan: 6, ember: 16, frost: 6 }[fighter];
  const rotation = time * (fighter === 'titan' ? 0 : .00052) - Math.PI / 2;
  if (fighter === 'arcane' || fighter === 'ember') {
    ellipse(canvas, center.x, center.y, radius, radius, color, alpha, 0, fighter === 'arcane' ? 2 : 6);
    ellipse(canvas, center.x, center.y, radius - 10, radius - 10, core, .8 * alpha, 0, 1.4);
  }
  for (let i = 0; i < count; i++) {
    const angle = rotation + TAU * i / count;
    const at = (length: number, turn = 0) => polar(center, radius * length, angle + turn);
    if (fighter === 'arcane') {
      line(canvas, at(1), at(1, TAU * 2 / count), 2, color, .78 * alpha);
      const star = at(1);
      glow(canvas, star.x, star.y, 14, color, alpha);
      for (let j = 0; j < 4; j++) streak(canvas, star, polar(star, j % 2 ? 22 : 13, j * TAU / 4), 4, core, alpha);
    } else if (fighter === 'shadow') {
      // Three swept crescents chase one another, like the tips of the scarf.
      const edge = [];
      for (let j = 0; j <= 12; j++) edge.push(at(.58 + .54 * j / 12, j * .13));
      for (let j = 11; j >= 0; j--) edge.push(at(.58 + .54 * j / 12 - .17 * Math.sin(j * Math.PI / 12), j * .13));
      shape(canvas, edge, color, alpha * .68);
      shape(canvas, edge, core, alpha * .75, 0, 1.4);
    } else if (fighter === 'titan') {
      const step = TAU / 6;
      shape(canvas, [at(.8, .03), at(1, .03), at(1, step - .03), at(.8, step - .03)], color, alpha * .32);
      line(canvas, at(1, .03), at(1, step - .03), 4, core, alpha);
      line(canvas, at(.74), at(.74, step), 2, color, alpha);
    } else if (fighter === 'frost') {
      line(canvas, at(.3), at(1.08), 4, color, alpha);
      for (const sign of [-1, 1]) {
        line(canvas, at(.66), at(.91, sign * .22), 4, core, alpha);
        line(canvas, at(.47), at(.68, sign * .26), 2, color, alpha);
      }
    } else if (fighter === 'sylva') {
      const tip = at(1.12, .26);
      shape(canvas, [at(.38), at(.79, -.06), tip, at(.76, .29)], color, .46 * alpha);
      streak(canvas, at(.52), tip, 2.4, core, alpha);
    } else {
      const heat = Math.sin(time * .012 + i * 5) * .14;
      streak(canvas, at(1), at(1.21 + heat, .12), i % 2 ? 6 : 12, i % 2 ? core : color, alpha);
    }
  }
}

/** Behind the receiver, impact lines fan out in the direction the blow is travelling. */
function burst(canvas: SkCanvas, fighter: FighterId, cue: CombatCue, point: Point, age: number) {
  'worklet';
  const { color, core, deep } = cue.blocked ? GUARD : ELEMENT[fighter];
  const p = span(age, 0, cue.finishing ? 490 : 310);
  if (age < 0 || p === 1) return;
  const radius = cue.finishing ? 310 : cue.move === 'signature' ? 228 : cue.move === 'kick' ? 185 : 142;
  const alpha = (1 - p) ** 2, spread = easeOut(p), direction = cue.blocked ? Math.PI : 0;
  glow(canvas, point.x, point.y, radius * .8, deep, .78 * alpha);
  for (let i = 0; i < 18; i++) {
    const angle = direction + (i - 8.5 + rand(i, 2) * .75) * .24;
    const length = (.55 + rand(i, 3) * .77) * radius;
    const base = polar(point, length * (.12 + .88 * spread), angle);
    const tip = polar(point, length * (.84 + .72 * spread), angle);
    streak(canvas, base, tip, (i % 3 ? 5 : 16) * (1 - p), i % 3 ? core : color, alpha);
  }
  ellipse(canvas, point.x, point.y, radius * (.35 + spread), radius * (.35 + spread), color, alpha, 0, 5 * alpha + .5);
}

/** Late shards keep moving when the impact lines have already cleared the silhouettes. */
function aftermath(canvas: SkCanvas, fighter: FighterId, target: Point, age: number) {
  'worklet';
  const { color, core } = ELEMENT[fighter];
  for (let i = 0; i < 18; i++) {
    const p = span(age, i * 11, 850 + i * 20);
    if (p <= 0 || p >= 1) continue;
    const lane = rand(i, 81) * 2 - 1;
    const x = target.x + lane * (35 + 220 * easeOut(p));
    const y = target.y + 190 * (rand(i, 5) - .5);
    const opacity = Math.sin(Math.PI * p);
    if (fighter === 'frost') {
      const at = { x, y: y - 120 * p + 470 * p * p };
      if (at.y < FEET.y) shape(canvas, [at, polar(at, 26, p * 5 + i), polar(at, 12, p * 5 + i + .8)], core, opacity);
    } else if (fighter === 'shadow') {
      const at = { x, y: y - 175 * p };
      streak(canvas, at, { x: x - lane * 54, y: at.y + 64 }, 6, color, opacity * .78);
    } else if (fighter === 'titan') {
      const at = { x, y: FEET.y - 510 * p };
      streak(canvas, at, { x, y: at.y + 140 }, 4, color, opacity);
    } else if (fighter === 'sylva') {
      const at = { x: x + 34 * Math.sin(p * 7), y: y + 154 * p };
      const turn = i + p * 6;
      shape(canvas, [at, polar(at, 12, turn - .6), polar(at, 25, turn), polar(at, 12, turn + .6)], color, opacity);
    } else if (fighter === 'arcane') {
      const at = { x, y: y - 360 * p * p };
      line(canvas, at, { x, y: at.y + 13 + 70 * p }, 2, color, opacity);
      dot(canvas, x, at.y, 4, core, opacity);
    } else {
      const height = y - 310 * p;
      const drift = x + Math.sin(i + p * 9) * 26;
      glow(canvas, drift, height, 10 * (1 - p), color, opacity);
      dot(canvas, drift, height, 4 * (1 - p), core, opacity);
    }
  }
}

/** All coordinates are in the attacker's mirrored rig, on the same clock as the painted bodies. */
export function drawArenaResponse(canvas: SkCanvas, fighter: FighterId, cue: CombatCue, time: number, target: Point) {
  'worklet';
  const contact = cue.contactMs - cue.delayMs, age = time - contact;
  const color = ELEMENT[fighter].color;
  if (cue.move === 'signature' || cue.finishing) {
    charge(canvas, fighter, time, contact, cue.finishing);
  } else {
    skid(canvas, FEET.x - 44, time - 145, -1, fighter === 'titan' ? 186 : 132, color);
  }
  if (cue.blocked && age >= -145 && age < 0) {
    const p = easeOut(span(age, -145, 0));
    ellipse(canvas, target.x, target.y, 34 * p, 107 * p, GUARD.color, p * .75, 0, 5);
    ellipse(canvas, target.x, target.y, 33 * p, 105 * p, GUARD.color, p * .34, 8);
  }
  burst(canvas, fighter, cue, target, age);
  skid(canvas, target.x, age - cue.hitStopMs, 1, cue.blocked ? 80 : 166, cue.blocked ? GUARD.color : color);
  if (cue.finishing && age > 0) aftermath(canvas, fighter, target, age);
}
