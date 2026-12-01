import {
  BlendMode, BlurStyle, ClipOp, PaintStyle, Skia, StrokeCap, StrokeJoin, type SkCanvas,
} from '@shopify/react-native-skia';

import {
  BULWARK_ARRIVE, BULWARK_IMPACT, HOME_RIG_ART, HOME_RIG_SPECS, SOLAR_LANCE, THORN_VOLLEY, apply, homeRigBodyPoint,
  homeRigPose, homeRigTransforms, type HomeRigFighter, type HomeRigPose,
} from './home-rig';
import {
  NIGHTBLADE_ART, NIGHTBLADE_CRESCENTS, NIGHTBLADE_SLASH, NIGHTBLADE_STORM, nightbladeContact, nightbladePose, projectJoint,
  type NightbladePose,
} from './nightblade-performance';

/**
 * Attack effects for the home performances, drawn imperatively into one Skia picture per frame.
 * Every effect is a pure function of the attack clock (ms into the signature), so the game, the
 * Motion Workbench and the tests all see the same frame for the same time. Coordinates are the
 * Brawler's stage pixels; anything held by the body goes through the body transform first.
 *
 * The opponent is imaginary and stands on the Brawler's right (see `opponentSpot`): every attack is
 * launched toward it, or takes effect at it. In battle a Brawler can face left instead: the public
 * draw functions take a `Facing` and then draw inside a scale(-1, 1) about the attacker (see
 * `beginFacing`). Nothing here draws text, so lettering never reads backwards.
 */
type Point = { x: number; y: number };
/** The part of the canvas the player can see, in the Brawler's stage pixels. */
export type View = { left: number; right: number; top: number };
const TAU = Math.PI * 2;
const GROUND = 490;

function clamp01(v: number) {
  'worklet';
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
/** Progress 0..1 through the window [a, b]. */
function span(t: number, a: number, b: number) {
  'worklet';
  return clamp01((t - a) / (b - a));
}
function easeOut(p: number) {
  'worklet';
  return 1 - (1 - p) * (1 - p);
}
function easeOutBack(p: number) {
  'worklet';
  const c = 1.9, q = p - 1;
  return 1 + (c + 1) * q * q * q + c * q * q;
}
/** Stable pseudo-random 0..1 per (particle, channel). */
function rand(i: number, k: number) {
  'worklet';
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function paint(color: string, alpha: number, blur = 0, stroke = 0, light = true) {
  'worklet';
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  p.setAlphaf(clamp01(alpha));
  if (blur > 0) p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur, true));
  if (stroke > 0) {
    p.setStyle(PaintStyle.Stroke);
    p.setStrokeWidth(stroke);
    p.setStrokeCap(StrokeCap.Round);
    p.setStrokeJoin(StrokeJoin.Round);
  }
  if (light) p.setBlendMode(BlendMode.Screen);
  return p;
}

function glow(canvas: SkCanvas, x: number, y: number, r: number, color: string, alpha: number) {
  'worklet';
  if (alpha <= .004 || r <= .05) return;
  canvas.drawCircle(x, y, r, paint(color, alpha, r * .55));
}
function dot(canvas: SkCanvas, x: number, y: number, r: number, color: string, alpha: number, light = true) {
  'worklet';
  if (alpha <= .004 || r <= .05) return;
  canvas.drawCircle(x, y, r, paint(color, alpha, 0, 0, light));
}
function line(canvas: SkCanvas, a: Point, b: Point, width: number, color: string, alpha: number, blur = 0) {
  'worklet';
  if (alpha <= .004 || width <= .05) return;
  canvas.drawLine(a.x, a.y, b.x, b.y, paint(color, alpha, blur, width));
}
function shape(canvas: SkCanvas, points: readonly Point[], color: string, alpha: number, blur = 0, stroke = 0, light = true) {
  'worklet';
  if (alpha <= .004 || points.length < 2) return;
  const builder = Skia.PathBuilder.Make();
  builder.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) builder.lineTo(points[i].x, points[i].y);
  builder.close();
  canvas.drawPath(builder.detach(), paint(color, alpha, blur, stroke, light));
}
function ellipse(canvas: SkCanvas, x: number, y: number, rx: number, ry: number, color: string, alpha: number, blur = 0, stroke = 0, light = true) {
  'worklet';
  if (alpha <= .004 || rx <= .05 || ry <= .05) return;
  canvas.drawOval(Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2), paint(color, alpha, blur, stroke, light));
}
function aboveGround(canvas: SkCanvas, floor = GROUND) {
  'worklet';
  canvas.save();
  canvas.clipRect(Skia.XYWHRect(-2000, -2000, 5000, floor + 2000), ClipOp.Intersect, true);
}

/** Which way an attack faces: 1 = the rival stands on the right (home stage, left battle seat), -1 = on the left. */
export type Facing = 1 | -1;

/**
 * Starts drawing for an attacker facing `direction`. Facing left, everything until `endFacing` is
 * drawn inside a scale(-1, 1) about the attacker's own centre line `pivotX` (stage px), and the
 * returned visible area is mirrored to match, so the rival still stands inside the canvas.
 * Effects mirror; STRIKE/BLOCK/KO lettering and damage numbers are drawn outside any flip.
 */
export function beginFacing(canvas: SkCanvas, direction: Facing, pivotX: number, view: View): View {
  'worklet';
  if (direction === 1) return view;
  canvas.save();
  canvas.translate(pivotX, 0);
  canvas.scale(-1, 1);
  canvas.translate(-pivotX, 0);
  return { left: 2 * pivotX - view.right, right: 2 * pivotX - view.left, top: view.top };
}

export function endFacing(canvas: SkCanvas, direction: Facing) {
  'worklet';
  if (direction === -1) canvas.restore();
}

/**
 * Where the imaginary opponent stands: on the floor to the Brawler's right, inside the visible
 * canvas, about a body-width clear of the Brawler. `right` is the Brawler's right edge and `floor`
 * its height, both in its own stage pixels; the opponent is the Brawler's size.
 */
export function opponentSpot(right: number, floor: number, view: View) {
  'worklet';
  const room = view.right - right;
  const x = room >= floor * .18 ? right + Math.min(room - floor * .1, floor * .3) : view.right - floor * .08;
  return { x, floor, chest: floor * .42, head: floor * .16, top: Math.min(view.top, 0) };
}

function homeOpponent(fighter: HomeRigFighter, view: View) {
  'worklet';
  const { stage } = HOME_RIG_ART[fighter];
  return opponentSpot(stage.width, stage.height, view);
}

/** A struck point: a hard four-point star with a ring, for hits on the imaginary opponent. */
function hit(canvas: SkCanvas, at: Point, size: number, color: string, core: string, p: number) {
  'worklet';
  if (p <= 0 || p >= 1) return;
  const a = 1 - p, e = easeOut(p);
  glow(canvas, at.x, at.y, size * (.6 + e), color, a);
  for (let k = 0; k < 4; k++) {
    const ang = k * Math.PI / 2 + .4, len = size * (1.6 - p * .6);
    line(canvas, { x: at.x - Math.cos(ang) * len, y: at.y - Math.sin(ang) * len },
      { x: at.x + Math.cos(ang) * len, y: at.y + Math.sin(ang) * len }, size * .14, core, a);
  }
  ellipse(canvas, at.x, at.y, size * (.5 + 1.6 * e), size * (.5 + 1.6 * e), color, a, .8, size * .12 * a + .4);
}

/** A body-held point on a home rig, through its layer and the whole-body transform. */
function held(fighter: HomeRigFighter, pose: HomeRigPose, layer: 'arm' | 'prop', p: Point) {
  'worklet';
  return homeRigBodyPoint(fighter, pose, apply(homeRigTransforms(fighter, pose)[layer], p));
}

// ----------------------------------------------------------------------------------------------
// Thorn Ranger — Thorn Volley: the leaf loads into the scanner; three seeker thorns curve away
// toward the arena, then a charged shot with a vine spiralling round it. Spent leaf shells drop.

function thornMuzzle(pose: HomeRigPose) {
  'worklet';
  return { at: held('sylva', pose, 'arm', THORN_VOLLEY.muzzle), angle: THORN_VOLLEY.axis + pose.arm };
}

function leafShell(canvas: SkCanvas, x: number, y: number, size: number, angle: number, color: string, alpha: number) {
  'worklet';
  if (alpha <= .004) return;
  canvas.save();
  canvas.translate(x, y);
  canvas.rotate(angle * 180 / Math.PI, 0, 0);
  canvas.drawOval(Skia.XYWHRect(-size, -size * .42, size * 2, size * .84), paint(color, alpha, 0, 0, false));
  canvas.restore();
}

function thornVolley(canvas: SkCanvas, t: number, pose: HomeRigPose, view: View) {
  'worklet';
  const green = '#9BF06B', core = '#F4FFE6', deep = '#3E9E3A';
  const now = thornMuzzle(pose);
  // Charge: motes of green light spiral into the tip while the leaf folds in.
  if (t < 760) {
    const charge = span(t, 120, 680) * (1 - span(t, 700, 760));
    for (let i = 0; i < 9; i++) {
      const start = 120 + i * 45, p = span(t, start, start + 420);
      if (p <= 0 || p >= 1) continue;
      const a = i * TAU / 9 + p * 2.6, r = 40 * (1 - p * p);
      glow(canvas, now.at.x + Math.cos(a) * r, now.at.y + Math.sin(a) * r, 2.6, green, .95 * Math.sin(p * Math.PI));
    }
    glow(canvas, now.at.x, now.at.y, 3 + 7 * charge, green, .95 * charge);
    dot(canvas, now.at.x, now.at.y, 1 + 1.8 * charge, core, charge);
  }
  // Head, chest, belly, then the charged shot centre-mass.
  const opponent = homeOpponent('sylva', view), spread = [-62, -8, 46, -10];
  for (let s = 0; s < THORN_VOLLEY.shots.length; s++) {
    const fire = THORN_VOLLEY.shots[s], big = s === THORN_VOLLEY.shots.length - 1, local = t - fire;
    if (local < 0) continue;
    const origin = thornMuzzle(homeRigPose('sylva', 'signature', fire));
    const m = origin.at;
    // Muzzle flash: a hard four-point star, longest along the barrel.
    if (local < 120) {
      const p = local / 120, a = 1 - p;
      glow(canvas, m.x, m.y, (big ? 26 : 16) * (.6 + p * .8), green, a);
      for (let k = 0; k < 4; k++) {
        const ang = origin.angle + k * Math.PI / 2, len = (big ? 42 : 25) * (1 - p * .4) * (k === 0 ? 1.6 : .7);
        line(canvas, m, { x: m.x + Math.cos(ang) * len, y: m.y + Math.sin(ang) * len }, big ? 4.4 : 3, core, a);
      }
    }
    // The thorn leaves along the barrel and bends onto the opponent.
    const target = { x: opponent.x - 12 + 8 * rand(s, 3), y: opponent.chest + spread[s] };
    const flight = big ? 360 : 280, u = local / flight;
    const c = { x: m.x + Math.cos(origin.angle) * 40, y: m.y + Math.sin(origin.angle) * 40 };
    const at = (v: number) => {
      const w = 1 - v;
      return { x: w * w * m.x + 2 * w * v * c.x + v * v * target.x, y: w * w * m.y + 2 * w * v * c.y + v * v * target.y };
    };
    if (u < 1) {
      const tail = Math.max(0, u - (big ? .5 : .4));
      let prev = at(tail);
      for (let j = 1; j <= 12; j++) {
        const v = tail + (u - tail) * j / 12, point = at(v), w = j / 12;
        line(canvas, prev, point, (big ? 14 : 8) * w, green, .65 * w, 3);
        line(canvas, prev, point, (big ? 4.4 : 2.8) * w, core, w);
        if (big) {
          // A vine spirals round the charged shot.
          const dx = point.x - prev.x, dy = point.y - prev.y, len = Math.hypot(dx, dy) || 1;
          const wave = 10 * Math.sin(j * 1.15 - t * .03);
          dot(canvas, point.x - dy / len * wave, point.y + dx / len * wave, 2.4 * w + .5, deep, .95 * w, false);
        }
        prev = point;
      }
      glow(canvas, prev.x, prev.y, big ? 17 : 10, green, 1);
      // A thorn point leads each shot.
      const head = at(Math.max(0, u - .03)), hx = prev.x - head.x, hy = prev.y - head.y, hl = Math.hypot(hx, hy) || 1;
      const tip = { x: prev.x + hx / hl * (big ? 14 : 10), y: prev.y + hy / hl * (big ? 14 : 10) };
      const side = big ? 5 : 3.4;
      shape(canvas, [tip, { x: prev.x - hy / hl * side, y: prev.y + hx / hl * side }, { x: prev.x + hy / hl * side, y: prev.y - hx / hl * side }], core, 1);
    } else {
      // Hit: a green splash, a ring, thorn spikes and leaf shrapnel thrown back.
      const l = local - flight, p = span(l, 0, big ? 560 : 400);
      if (p < 1) {
        glow(canvas, target.x, target.y, (big ? 18 : 10) + (big ? 44 : 24) * easeOut(p), green, 1 - p);
        dot(canvas, target.x, target.y, (big ? 7 : 4.5) * (1 - p), core, 1 - p);
        const r = (big ? 14 : 8) + (big ? 48 : 26) * easeOut(p);
        ellipse(canvas, target.x, target.y, r, r, green, 1 - p, .8, 2.6 * (1 - p) + .5);
        for (let k = 0; k < (big ? 9 : 5); k++) {
          const a = Math.PI * .5 + (k / (big ? 8 : 4) - .5) * Math.PI * 1.4 + rand(fire, k) * .3;
          const reach = (big ? 38 : 20) * easeOut(span(l, 0, 120)) * (1 - span(l, 240, big ? 560 : 400));
          const base = { x: target.x + Math.cos(a) * 3, y: target.y + Math.sin(a) * 3 };
          const point = { x: target.x - Math.cos(a) * reach, y: target.y + Math.sin(a) * reach * .9 };
          const nx = -Math.sin(a) * 2.2, ny = Math.cos(a) * 2.2;
          shape(canvas, [{ x: base.x + nx, y: base.y + ny }, point, { x: base.x - nx, y: base.y - ny }], deep, 1 - p, 0, 0, false);
          shape(canvas, [{ x: base.x + nx, y: base.y + ny }, point, { x: base.x - nx, y: base.y - ny }], green, .8 * (1 - p), 0, .7);
        }
        for (let k = 0; k < (big ? 5 : 3); k++) {
          const tau = l / 1000, vx = -(70 + 110 * rand(fire, k + 20)), vy = -60 + 150 * (rand(fire, k + 24) - .5);
          leafShell(canvas, target.x + vx * tau, target.y + vy * tau + 520 * tau * tau, 3, rand(fire, k + 28) * TAU + l * .02, green, 1 - p);
        }
      }
    }
    if (big && local < 380) {
      const p = local / 380;
      ellipse(canvas, m.x, m.y, 6 + 36 * easeOut(p), 6 + 36 * easeOut(p), green, 1 - p, 1, 2.2 * (1 - p) + .5);
    }
    // Spent leaf shells tumble out of the scanner.
    if (local < 720) {
      for (let k = 0; k < (big ? 4 : 2); k++) {
        const tau = local / 1000, vx = -60 + 70 * rand(fire, k), vy = -110 - 80 * rand(fire, k + 5);
        leafShell(canvas, m.x - 8 + vx * tau, m.y + 4 + vy * tau + 650 * tau * tau, 3.4,
          rand(fire, k + 9) * TAU + local * .02, k % 2 ? green : deep, 1 - local / 720);
      }
    }
  }
}

// ----------------------------------------------------------------------------------------------
// Iron Bastion — Bulwark Slam: gold pours into the shield, he hops and lands; a shockwave races along
// the floor to the opponent, and pillars of gold light burst up beneath them.

function rubble(canvas: SkCanvas, seed: number, at: Point, spread: number, l: number, gold: string) {
  'worklet';
  for (let k = 0; k < 8; k++) {
    const tau = l / 1000, vx = (rand(seed + k, 3) - .5) * 240, vy = -(240 + 220 * rand(seed + k, 4));
    const x = at.x + (rand(seed + k, 2) - .5) * spread + vx * tau, y = at.y - 4 + vy * tau + 650 * tau * tau;
    if (tau > .12 && y > at.y + 2) continue;
    const size = 4 + 4 * rand(seed + k, 5), spin = tau * 9 * (rand(seed + k, 6) - .5) * 2;
    const rock = [0, 1, 2, 3, 4].map(j => {
      const a = spin + j * TAU / 5 + rand(seed + k, j + 7) * .5, r = size * (.65 + .5 * rand(seed + k, j + 11));
      return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
    });
    glow(canvas, x, y, size * 1.6, gold, .35);
    shape(canvas, rock, '#3A3226', 1, 0, 0, false);
    shape(canvas, rock, gold, .95, 0, 1.2);
  }
}

function bulwarkSlam(canvas: SkCanvas, t: number, pose: HomeRigPose, view: View) {
  'worklet';
  const gold = '#FFC860', core = '#FFF2C4';
  const { stage } = HOME_RIG_ART.titan, floor = stage.height - 3, feet = { x: stage.width / 2, y: floor };
  const opponent = homeOpponent('titan', view);
  const shield = held('titan', pose, 'prop', { x: 44, y: 312 });
  if (t < BULWARK_IMPACT + 40) {
    for (let i = 0; i < 12; i++) {
      const start = 120 + i * 40, p = span(t, start, start + 380);
      if (p <= 0 || p >= 1) continue;
      const a = i * TAU / 12 + p * 1.8, r = 74 * (1 - p * p);
      glow(canvas, shield.x + Math.cos(a) * r, shield.y + Math.sin(a) * r * 1.3, 3.6, gold, .95 * Math.sin(p * Math.PI));
      dot(canvas, shield.x + Math.cos(a) * r, shield.y + Math.sin(a) * r * 1.3, 1.3, core, Math.sin(p * Math.PI));
    }
    const charge = span(t, 200, 900);
    glow(canvas, shield.x, shield.y, 20 + 26 * charge, gold, .35 * charge);
  }
  const l = t - BULWARK_IMPACT;
  if (l < 0) return;
  // The landing: a flash at his feet, short cracks and a little rubble.
  if (l < 240) {
    const p = l / 240;
    glow(canvas, feet.x, feet.y - 12, 30 + 80 * easeOut(p), gold, (1 - p) * .85);
    ellipse(canvas, feet.x, feet.y, 40 + 100 * easeOut(p), 6, core, 1 - p, 3);
  }
  rubble(canvas, 0, feet, 110, l, gold);
  // The shockwave runs along the floor to the opponent, tearing a glowing crack behind it.
  const start = feet.x + 40, run = easeOut(span(t, BULWARK_IMPACT + 15, BULWARK_ARRIVE));
  const front = start + (opponent.x - start) * run, crack = 1 - span(t, 1500, 2100);
  if (run > 0) {
    let prev = { x: start, y: floor };
    for (let j = 1; j <= 16; j++) {
      const x = start + (front - start) * j / 16;
      if (x <= prev.x) break;
      const point = { x, y: floor - 1 + (rand(j, 1) - .5) * 5 };
      line(canvas, prev, point, 2.2, gold, crack, .8);
      line(canvas, prev, point, .9, core, crack);
      prev = point;
    }
  }
  if (run > 0 && run < 1) {
    // The wave front: a rolling arc of gold and a kicked-up wall of dust.
    line(canvas, { x: Math.max(start, front - 70), y: floor - 3 }, { x: front, y: floor - 3 }, 12, gold, .55, 5);
    line(canvas, { x: Math.max(start, front - 50), y: floor - 3 }, { x: front, y: floor - 3 }, 3, core, .95);
    ellipse(canvas, front, floor - 20, 20, 42, gold, .55, 8);
    ellipse(canvas, front, floor - 16, 12, 34, core, .95, 1, 3);
    glow(canvas, front, floor - 8, 16, core, .8);
    for (let k = 0; k < 5; k++) {
      dot(canvas, front - 8 - k * 12, floor - 10 - k * 6, 10 + k * 4, '#B9A78A', .32 * (1 - k / 5), false);
    }
  }
  // Pillars of gold light burst up from the floor beneath the opponent, hold, and fade.
  const a = t - BULWARK_ARRIVE;
  if (a >= 0) {
    const fade = 1 - span(a, 520, 870), top = opponent.top - 20;
    if (a < 260) {
      const p = a / 260;
      glow(canvas, opponent.x, floor - 10, 30 + 90 * easeOut(p), gold, (1 - p) * .9);
    }
    {
      const p = span(a, 0, 700);
      if (p < 1) ellipse(canvas, opponent.x, floor, 20 + 90 * easeOut(p), (20 + 90 * easeOut(p)) * .16, gold, 1 - p, 1, 2.6 * (1 - p) + .4);
    }
    const PILLARS = [{ dx: -34, w: 22 }, { dx: 0, w: 38 }, { dx: 30, w: 20 }];
    for (let k = 0; k < PILLARS.length; k++) {
      const { dx, w } = PILLARS[k], rise = easeOut(span(a, k * 45, 150 + k * 45));
      if (rise <= 0 || fade <= 0) continue;
      const x = opponent.x + dx, height = (floor - top) * rise, y = floor - height, half = w / 2 * (.7 + .3 * fade);
      const body = [{ x: x - half, y: floor }, { x: x - half, y }, { x: x + half, y }, { x: x + half, y: floor }];
      shape(canvas, body, gold, .45 * fade, 7);
      shape(canvas, [{ x: x - half * .45, y: floor }, { x: x - half * .45, y }, { x: x + half * .45, y }, { x: x + half * .45, y: floor }],
        core, .9 * fade, 1.5);
      line(canvas, { x: x - half, y: floor }, { x: x - half, y }, 1.2, core, .7 * fade);
      line(canvas, { x: x + half, y: floor }, { x: x + half, y }, 1.2, core, .7 * fade);
      // Sparks stream up inside each pillar.
      for (let j = 0; j < 5; j++) {
        const climb = ((a * .5 + j * 47 + k * 31) % Math.max(1, height));
        dot(canvas, x + (rand(k, j) - .5) * half, floor - climb, 1.8, core, fade * .9);
      }
    }
    rubble(canvas, 40, { x: opponent.x, y: floor }, 70, a, gold);
  }
}

// ----------------------------------------------------------------------------------------------
// Ember Sentinel — Solar Lance: the pulse is tossed high, hangs there, and burns a lance of fire
// across into the opponent, who erupts in a fireball; then the pulse drops back into her palm.

function solarLance(canvas: SkCanvas, t: number, pose: HomeRigPose, view: View) {
  'worklet';
  const orange = '#FF8A2A', core = '#FFF0C8', red = '#FF4A1A', smoke = '#3B3434', pivot = HOME_RIG_SPECS.ember.spinPivot!;
  const orb = (p: HomeRigPose) => held('ember', p, 'prop', pivot);
  const opponent = homeOpponent('ember', view), target = { x: opponent.x - 10, y: opponent.chest };
  if (t < 640) {
    const c = orb(pose), charge = span(t, 120, 600);
    for (let i = 0; i < 8; i++) {
      const start = 100 + i * 50, p = span(t, start, start + 380);
      if (p <= 0 || p >= 1) continue;
      const a = i * TAU / 8 - p * 3, r = 34 * (1 - p * p);
      glow(canvas, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, 2.4, orange, .95 * Math.sin(p * Math.PI));
    }
    glow(canvas, c.x, c.y, 14 + 10 * charge, red, .45 * charge);
  }
  // A comet tail behind the tossed pulse.
  if (t > 600 && t < SOLAR_LANCE.apex + 40) {
    for (let k = 1; k <= 7; k++) {
      const at = t - k * 26;
      if (at < 600) break;
      const ghost = homeRigPose('ember', 'signature', at), c = orb(ghost), w = 1 - k / 8;
      glow(canvas, c.x, c.y, 10 * w * ghost.propScale + 2, k < 3 ? core : orange, .55 * w);
    }
  }
  // The pulse gathers itself at the apex...
  {
    const p = span(t, SOLAR_LANCE.apex - 60, SOLAR_LANCE.start + 40);
    if (p > 0 && p < 1) {
      const c = orb(pose);
      glow(canvas, c.x, c.y, 10 + 30 * Math.sin(p * Math.PI), core, Math.sin(p * Math.PI));
    }
  }
  // ...and burns a lance across to the opponent.
  const on = easeOut(span(t, SOLAR_LANCE.start, SOLAR_LANCE.start + 90)), off = span(t, SOLAR_LANCE.end - 70, SOLAR_LANCE.end);
  if (t >= SOLAR_LANCE.start && t < SOLAR_LANCE.end) {
    const source = orb(pose), head = { x: source.x + (target.x - source.x) * on, y: source.y + (target.y - source.y) * on };
    const dx = head.x - source.x, dy = head.y - source.y, length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length;
    const width = (1 - off) * (1 + .14 * Math.sin(t * .05));
    line(canvas, source, head, 30 * width, red, .5, 8);
    line(canvas, source, head, 17 * width, orange, .92, 2);
    line(canvas, source, head, 6 * width, core, 1);
    // Heat runs down the lance.
    for (let k = 0; k < 6; k++) {
      const s = (t * .9 + k * length / 6) % length;
      glow(canvas, source.x + ux * s, source.y + uy * s, 9 * width, core, .7);
    }
    // Embers peel off it.
    for (let k = 0; k < 12; k++) {
      const age = ((t + k * 37) % 320) / 320, s = rand(k, 1) * length, side = (rand(k, 2) - .5) * 2;
      dot(canvas, source.x + ux * s - uy * side * age * 26, source.y + uy * s + ux * side * age * 26 - age * 18, 1.7, core, (1 - age) * width);
    }
    glow(canvas, source.x, source.y, 20 * width, core, .9);
    // The opponent burns while the lance holds.
    const burn = span(t, SOLAR_LANCE.start + 70, SOLAR_LANCE.end);
    if (on >= 1) {
      glow(canvas, target.x, target.y, 18 + 20 * burn + 5 * Math.sin(t * .06), orange, .95);
      glow(canvas, target.x, target.y, 9 + 9 * burn, core, 1);
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + (k - 2.5) * .5, flick = 14 + 10 * Math.sin(t * .04 + k * 1.7);
        ellipse(canvas, target.x + Math.cos(a) * 12, target.y + Math.sin(a) * 12 - flick * .4, 4, flick * .6, k % 2 ? orange : red, .8, 1.5);
      }
    }
  }
  // The explosion as the lance cuts out.
  const l = t - (SOLAR_LANCE.end - 20);
  if (l >= 0 && l < 760) {
    const p = l / 760, e = easeOut(p);
    glow(canvas, target.x, target.y, 34 + 80 * e, red, 1 - p);
    glow(canvas, target.x, target.y, 22 + 44 * e, orange, (1 - p) * .9);
    glow(canvas, target.x, target.y, 12 * (1 - p), core, 1 - p);
    ellipse(canvas, target.x, target.y, 20 + 100 * e, 20 + 100 * e, orange, 1 - p, 1, 3 * (1 - p) + .4);
    for (let k = 0; k < 8; k++) {
      const a = k * TAU / 8 + .3, reach = 20 + 60 * e;
      ellipse(canvas, target.x + Math.cos(a) * reach, target.y + Math.sin(a) * reach, 7 * (1 - p) + 1, 7 * (1 - p) + 1, k % 2 ? orange : red, 1 - p, 2);
    }
    for (let k = 0; k < 6; k++) {
      dot(canvas, target.x + (rand(k, 4) - .5) * 70, target.y - 20 - 60 * e - rand(k, 5) * 30, 10 + 18 * e, smoke, .4 * (1 - p), false);
    }
    for (let k = 0; k < 14; k++) {
      const a = rand(k, 6) * TAU, v = 140 + 160 * rand(k, 7), s = l / 1000;
      dot(canvas, target.x + Math.cos(a) * v * s, target.y + Math.sin(a) * v * s + 500 * s * s, 1.8, core, 1 - p);
    }
    ellipse(canvas, opponent.x, opponent.floor - 2, 26 + 20 * e, 5, red, .55 * (1 - p), 2);
  }
  // A fresh glow as the pulse lands back in her palm.
  {
    const p = span(t, 1700, 2000);
    if (p > 0 && p < 1) {
      const c = orb(pose);
      glow(canvas, c.x, c.y, 6 + 22 * Math.sin(p * Math.PI), core, Math.sin(p * Math.PI));
    }
  }
}

// ----------------------------------------------------------------------------------------------
// Frost Warden — Cryo Lock: data rings spin up round the hologram; it fires a targeting reticle onto
// the floor under the opponent; on lock, ice crystals erupt beneath them and shatter.

const CRYSTALS = [
  { dx: -38, h: 90, tilt: -.3, w: 18 }, { dx: -19, h: 150, tilt: -.13, w: 24 }, { dx: 0, h: 205, tilt: 0, w: 31 },
  { dx: 18, h: 140, tilt: .13, w: 24 }, { dx: 36, h: 80, tilt: .32, w: 16 },
];

function cryoLock(canvas: SkCanvas, t: number, pose: HomeRigPose, view: View) {
  'worklet';
  const cyan = '#7FE3FF', core = '#E6FBFF', ice = '#CFF6FF', shade = '#6FCBEF', pivot = HOME_RIG_SPECS.frost.spinPivot!;
  const orb = held('frost', pose, 'prop', pivot), opponent = homeOpponent('frost', view);
  const floor = opponent.floor - 2, target = { x: opponent.x, y: floor };
  // Data rings orbit the spinning hologram.
  const rings = span(t, 100, 400) * (1 - span(t, 850, 1000));
  for (let k = 0; k < 2; k++) {
    if (rings <= 0) break;
    const rx = (26 + k * 9) * pose.propScale, ry = rx * .32, turn = (k ? -1 : 1) * t * .006 + k;
    canvas.save();
    canvas.translate(orb.x, orb.y);
    canvas.rotate(turn * 180 / Math.PI * .25, 0, 0);
    ellipse(canvas, 0, 0, rx, ry, cyan, .85 * rings, .6, 1.3);
    for (let j = 0; j < 3; j++) {
      const a = turn * 3 + j * TAU / 3;
      dot(canvas, Math.cos(a) * rx, Math.sin(a) * ry, 1.6, core, rings);
    }
    canvas.restore();
  }
  // Launch: a streak from the hologram to the floor target.
  {
    const p = span(t, 850, 1000);
    if (p > 0 && t < 1080) {
      const start = held('frost', homeRigPose('frost', 'signature', 850), 'prop', pivot), q = p * p;
      const head = { x: start.x + (target.x - start.x) * q, y: start.y + (target.y - 6 - start.y) * q };
      const fade = 1 - span(t, 1000, 1080);
      line(canvas, start, head, 3.4, cyan, .75 * fade, 2);
      line(canvas, start, head, 1.1, core, fade);
      glow(canvas, head.x, head.y, 7, cyan, fade);
    }
  }
  // The reticle lands flat on the floor, closes, and locks.
  {
    const a = span(t, 900, 960) * (1 - span(t, 1250, 1450));
    if (a > 0) {
      const settle = easeOut(span(t, 900, 1060)), s = 2.2 - 1.2 * settle, spin = (1 - settle) * Math.PI / 2;
      canvas.save();
      canvas.translate(target.x, target.y - 2);
      canvas.scale(1, .38);
      canvas.rotate(spin * 180 / Math.PI, 0, 0);
      ellipse(canvas, 0, 0, 26 * s, 26 * s, cyan, .18 * a, 4);
      ellipse(canvas, 0, 0, 26 * s, 26 * s, cyan, a, .6, 2.2);
      ellipse(canvas, 0, 0, 9 * s, 9 * s, core, a, 0, 1.6);
      for (let k = 0; k < 4; k++) {
        const ang = Math.PI / 4 + k * Math.PI / 2, r = 36 * s, c = Math.cos(ang), sn = Math.sin(ang);
        const corner = { x: c * r, y: sn * r };
        line(canvas, corner, { x: corner.x - Math.sign(c) * 12 * s, y: corner.y }, 3, core, a);
        line(canvas, corner, { x: corner.x, y: corner.y - Math.sign(sn) * 12 * s }, 3, core, a);
        line(canvas, { x: c * 12 * s, y: sn * 12 * s }, { x: c * 20 * s, y: sn * 20 * s }, 1.6, cyan, a);
      }
      canvas.restore();
    }
    const lock = span(t, 1050, 1170);
    if (lock > 0 && lock < 1) {
      glow(canvas, target.x, target.y - 8, 12 + 30 * lock, core, 1 - lock);
      ellipse(canvas, target.x, target.y - 2, 14 + 40 * easeOut(lock), (14 + 40 * easeOut(lock)) * .38, core, 1 - lock, .6, 2);
    }
  }
  // Ice erupts at the lock, holds, and shatters.
  aboveGround(canvas, floor);
  for (let k = 0; k < CRYSTALS.length; k++) {
    const c = CRYSTALS[k], x = target.x + c.dx, start = 1100 + Math.abs(k - 2) * 50;
    const grow = easeOutBack(span(t, start, start + 170));
    if (grow <= 0 || t >= 1880) continue;
    const h = c.h * grow, tip = { x: x + Math.sin(c.tilt) * h, y: floor - Math.cos(c.tilt) * h };
    const left = { x: x - c.w / 2, y: floor + 2 }, right = { x: x + c.w / 2, y: floor + 2 }, ridge = { x: x + c.w * .12, y: floor + 2 };
    shape(canvas, [left, tip, right], cyan, .45, 4);
    shape(canvas, [left, tip, right], ice, .9, 0, 0, false);
    shape(canvas, [left, tip, ridge], shade, .55, 0, 0, false);
    shape(canvas, [left, tip, right], core, .95, 0, 1);
  }
  canvas.restore();
  for (let k = 0; k < 5; k++) {
    const p = span(t, 1100 + k * 40, 1700 + k * 40);
    if (p <= 0 || p >= 1) continue;
    dot(canvas, target.x + (k - 2) * 15, floor - 6 - 8 * p, 5 + 12 * easeOut(p), core, .3 * (1 - p), false);
  }
  {
    const p = span(t, 1880, 2320), tau = (t - 1880) / 1000;
    if (p > 0 && p < 1) {
      for (let k = 0; k < CRYSTALS.length; k++) {
        const c = CRYSTALS[k], x = target.x + c.dx;
        for (let j = 0; j < 6; j++) {
          const f = .1 + .8 * rand(k, j), sx = x + Math.sin(c.tilt) * c.h * f, sy = floor - Math.cos(c.tilt) * c.h * f;
          const vx = (rand(k, j + 7) - .5) * 230, vy = -(70 + 150 * rand(k, j + 13));
          const px = sx + vx * tau, py = sy + vy * tau + 450 * tau * tau, size = 2.6 + 3 * rand(k, j + 19), a = tau * 10 + j;
          const shard = [0, 1, 2].map(q => ({ x: px + Math.cos(a + q * 2.1) * size, y: py + Math.sin(a + q * 2.1) * size }));
          shape(canvas, shard, ice, 1 - p, 0, 0, false);
          shape(canvas, shard, core, 1 - p, 0, .8);
        }
      }
    }
  }
}

/** One frame of a home rig's attack, in stage coordinates. Nothing is drawn outside the attack. */
export function drawHomeRigAttack(canvas: SkCanvas, fighter: HomeRigFighter, pose: HomeRigPose, view: View, direction: Facing = 1) {
  'worklet';
  const t = pose.attack;
  if (t < 0) return;
  const seen = beginFacing(canvas, direction, HOME_RIG_ART[fighter].stage.width / 2, view);
  if (fighter === 'sylva') thornVolley(canvas, t, pose, seen);
  else if (fighter === 'titan') bulwarkSlam(canvas, t, pose, seen);
  else if (fighter === 'ember') solarLance(canvas, t, pose, seen);
  else cryoLock(canvas, t, pose, seen);
  endFacing(canvas, direction);
}

// ----------------------------------------------------------------------------------------------
// Nightblade — Crescent Storm: both crescents breathe with light; in the attack her thumb ignites a
// blade along the bracer, the forearm flicks the light into the sky over the opponent, and crescent
// blades rain down through them, ending in one giant crescent.

const { joints: NB } = NIGHTBLADE_ART;
/** The blade, in rest geometry: from the bracer housing out past the knuckles along the forearm. */
function bladeTip(length: number): Point {
  'worklet';
  const dx = NB.bracerWrist.x - NB.bracerElbow.x, dy = NB.bracerWrist.y - NB.bracerElbow.y, d = Math.hypot(dx, dy);
  return { x: NB.bracerWrist.x + dx / d * length, y: NB.bracerWrist.y + dy / d * length };
}
const BLADE = 64;

function swept(angle: number, point: Point) {
  'worklet';
  return projectJoint(point, NB.bracerElbow, NB.bracerElbow, angle);
}

/**
 * A crescent sword trail swept by the blade from the start of the slash to `until`. Radii are
 * fractions along the blade (housing 0, tip 1); each edge is `a + b * age`, where age runs from 0 at
 * the start of the swing to 1 at the blade now, so the trail is thick at the blade and tapers away.
 */
function slashTrail(canvas: SkCanvas, until: number, inner: readonly [number, number], outer: readonly [number, number],
  alpha: number, color: string, blur = 0) {
  'worklet';
  const start = NIGHTBLADE_SLASH.start, end = Math.min(until, NIGHTBLADE_SLASH.end + 10), steps = 18;
  if (end <= start || alpha <= .004) return;
  const housing = NB.bracerContact, tip = bladeTip(BLADE);
  const at = (r: number, angle: number) =>
    swept(angle, { x: housing.x + (tip.x - housing.x) * r, y: housing.y + (tip.y - housing.y) * r });
  let previous = nightbladePose('signature', start).bracer, before = 0;
  for (let k = 1; k <= steps; k++) {
    const angle = nightbladePose('signature', start + (end - start) * k / steps).bracer, age = k / steps;
    shape(canvas, [at(inner[0] + inner[1] * before, previous), at(outer[0] + outer[1] * before, previous),
      at(outer[0] + outer[1] * age, angle), at(inner[0] + inner[1] * age, angle)], color, alpha * (.12 + .88 * age), blur);
    previous = angle;
    before = age;
  }
}

/** A crescent of red light, convex side leading, centred at `at` and facing `heading`. */
function crescent(canvas: SkCanvas, at: Point, heading: number, radius: number, alpha: number) {
  'worklet';
  const c = Math.cos(heading), s = Math.sin(heading), points: Point[] = [];
  const place = (x: number, y: number) => ({ x: at.x + x * c - y * s, y: at.y + x * s + y * c });
  for (let i = 0; i <= 10; i++) {
    const a = -1.25 + 2.5 * i / 10;
    points.push(place(Math.cos(a) * radius, Math.sin(a) * radius));
  }
  for (let i = 10; i >= 0; i--) {
    const a = -1.1 + 2.2 * i / 10;
    points.push(place(Math.cos(a) * radius * .92 - radius * .42, Math.sin(a) * radius * .92));
  }
  shape(canvas, points, '#FF2A4A', .7 * alpha, 5);
  shape(canvas, points, '#FF2A4A', .95 * alpha);
  const edge: Point[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = -1.1 + 2.2 * i / 8;
    edge.push(place(Math.cos(a) * radius * .97, Math.sin(a) * radius * .97));
  }
  for (let i = 1; i < edge.length; i++) line(canvas, edge[i - 1], edge[i], 1.6, '#FFFFFF', alpha * Math.sin(i / 8 * Math.PI));
}

function nightbladeAttack(canvas: SkCanvas, pose: NightbladePose, view: View) {
  'worklet';
  const red = '#FF2A4A', hot = '#FFD2CB', white = '#FFFFFF';
  // Both painted crescents glow and breathe.
  const housing = nightbladeContact(pose).housing;
  const checking = projectJoint(NIGHTBLADE_CRESCENTS.checking, NB.checkingElbow, NB.checkingElbow, pose.checking);
  const shine = .16 + .42 * pose.pulse;
  glow(canvas, housing.x - 3, housing.y, 11, red, shine);
  glow(canvas, checking.x, checking.y, 11, red, shine);
  const t = pose.attack;
  if (t < 0) return;
  // The thumb ignites a blade of light along the bracer.
  const extend = easeOut(span(t, 770, 1000)) * (1 - span(t, 1300, 1460));
  if (extend > 0) {
    const flicker = .85 + .15 * Math.sin(t * .07);
    const base = swept(pose.bracer, NB.bracerContact), tip = swept(pose.bracer, bladeTip(BLADE * extend));
    const dx = tip.x - base.x, dy = tip.y - base.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const edge = [{ x: base.x + nx * 3, y: base.y + ny * 3 }, { x: (base.x + tip.x) / 2 + nx * 6, y: (base.y + tip.y) / 2 + ny * 6 }, tip,
      { x: (base.x + tip.x) / 2 + nx * 1.5, y: (base.y + tip.y) / 2 + ny * 1.5 }, { x: base.x - nx * 1.5, y: base.y - ny * 1.5 }];
    shape(canvas, edge, red, .75 * flicker, 4);
    shape(canvas, edge, red, .95 * flicker);
    line(canvas, base, tip, 1.1, hot, flicker);
  }
  // The flick: a short crescent trail as the forearm whips down.
  const fade = 1 - span(t, 1290, 1460);
  if (t >= NIGHTBLADE_SLASH.start && fade > 0) {
    slashTrail(canvas, t, [1, -.4], [1, 0], .7 * fade, red, 4);
    slashTrail(canvas, t, [1, -.4], [1, 0], fade, red);
    slashTrail(canvas, t, [.99, -.04], [1.01, 0], fade, white);
  }
  const { stage } = NIGHTBLADE_ART, opponent = opponentSpot(stage.width, stage.height, view), floor = stage.height - 3;
  const sky = opponent.top - 40;
  // The light leaves the blade for the sky above the opponent, and a red rift opens there.
  {
    const p = span(t, NIGHTBLADE_STORM.summon, NIGHTBLADE_STORM.summon + 150), gone = 1 - span(t, 1420, 1520);
    if (p > 0 && gone > 0) {
      const from = swept(nightbladePose('signature', NIGHTBLADE_SLASH.end).bracer, bladeTip(BLADE));
      const to = { x: opponent.x - 20, y: sky + 30 }, q = p * p;
      const head = { x: from.x + (to.x - from.x) * q, y: from.y + (to.y - from.y) * q };
      line(canvas, from, head, 7, red, .7 * gone, 3);
      line(canvas, from, head, 2.2, white, gone);
      glow(canvas, head.x, head.y, 9, hot, gone);
    }
    const rift = span(t, 1380, 1500) * (1 - span(t, 2350, 2600));
    if (rift > 0) {
      const y = opponent.top + 26;
      ellipse(canvas, opponent.x, y, 70 * rift, 12 * rift, red, .55 * rift, 8);
      ellipse(canvas, opponent.x, y, 54 * rift, 5 * rift, hot, .8 * rift, 1.5);
    }
  }
  // Crescent blades rain down onto the opponent, cutting as they pass, and bite into the floor.
  for (let i = 0; i < 9; i++) {
    const spawn = NIGHTBLADE_STORM.rain + i * 75, fall = 250, l = t - spawn;
    if (l < 0) continue;
    const from = { x: opponent.x + 34 + (rand(i, 1) - .5) * 60, y: sky };
    const to = { x: opponent.x + (rand(i, 2) - .5) * 80, y: floor - 4 };
    const heading = Math.atan2(to.y - from.y, to.x - from.x), at = (u: number) => ({ x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u });
    if (l < fall) {
      const u = l / fall;
      for (let k = 3; k >= 1; k--) if (u - k * .09 > 0) crescent(canvas, at(u - k * .09), heading, 18, .25 / k);
      crescent(canvas, at(u), heading, 18, 1);
    } else if (l < fall + 420) {
      const p = (l - fall) / 420;
      aboveGround(canvas, floor);
      crescent(canvas, { x: to.x, y: to.y + 8 }, heading, 18, 1 - p);
      canvas.restore();
      ellipse(canvas, to.x, floor, 10 + 18 * easeOut(p), 3, red, .8 * (1 - p), 1.5);
      for (let k = 0; k < 4; k++) {
        const a = -Math.PI / 2 + (rand(i, k + 4) - .5) * 2.4, v = 100 + 90 * rand(i, k + 8), s = (l - fall) / 1000;
        dot(canvas, to.x + Math.cos(a) * v * s, floor - 2 + Math.sin(a) * v * s + 500 * s * s, 1.4, hot, 1 - p);
      }
    }
    // Where a blade passes through the opponent's chest it leaves a cut.
    const cross = (opponent.chest - from.y) / (to.y - from.y), cut = (l - cross * fall) / 180;
    if (i % 2 === 0 && cut > 0 && cut < 1) {
      const c = at(cross), a = 1 - cut, r = 14 + 8 * cut;
      line(canvas, { x: c.x - r, y: c.y - r * .7 }, { x: c.x + r, y: c.y + r * .7 }, 2.2, white, a);
      line(canvas, { x: c.x - r, y: c.y - r * .7 }, { x: c.x + r, y: c.y + r * .7 }, 6, red, .6 * a, 2);
    }
  }
  // The final crescent drops straight through the opponent: a red X, a ring on the floor, sparks.
  {
    const l = t - NIGHTBLADE_STORM.finale, fall = 200, from = { x: opponent.x, y: sky - 20 }, to = { x: opponent.x, y: floor - 8 };
    if (l >= 0 && l < fall) {
      const u = (l / fall) * (l / fall), at = { x: from.x, y: from.y + (to.y - from.y) * u };
      for (let k = 3; k >= 1; k--) crescent(canvas, { x: at.x, y: at.y - k * 26 }, Math.PI / 2, 30, .22 / k);
      crescent(canvas, at, Math.PI / 2, 30, 1);
    } else if (l >= fall && l < fall + 520) {
      const p = (l - fall) / 520, a = 1 - p, r = 46 + 10 * p, c = { x: opponent.x, y: opponent.chest };
      glow(canvas, c.x, c.y, 30 + 50 * easeOut(p), red, .8 * a);
      for (const s of [1, -1]) {
        line(canvas, { x: c.x - r, y: c.y - s * r }, { x: c.x + r, y: c.y + s * r }, 9, red, .7 * a, 3);
        line(canvas, { x: c.x - r, y: c.y - s * r }, { x: c.x + r, y: c.y + s * r }, 2.6, white, a);
      }
      ellipse(canvas, opponent.x, floor, 20 + 80 * easeOut(p), (20 + 80 * easeOut(p)) * .16, red, a, 1, 2.4 * a + .4);
      for (let k = 0; k < 12; k++) {
        const ang = rand(k, 11) * TAU, v = 140 + 160 * rand(k, 12), s = (l - fall) / 1000;
        const at = { x: c.x + Math.cos(ang) * v * s, y: c.y + Math.sin(ang) * v * s + 400 * s * s };
        line(canvas, at, { x: at.x - Math.cos(ang) * 6, y: at.y - Math.sin(ang) * 6 }, 1.4, k % 2 ? red : hot, a);
      }
    }
  }
}

/** One frame of Nightblade's crescents and attack, facing `direction`. */
export function drawNightbladeAttack(canvas: SkCanvas, pose: NightbladePose, view: View, direction: Facing = 1) {
  'worklet';
  const seen = beginFacing(canvas, direction, NIGHTBLADE_ART.stage.width / 2, view);
  nightbladeAttack(canvas, pose, seen);
  endFacing(canvas, direction);
}

// ----------------------------------------------------------------------------------------------
// Astral Sage — Constellation Strike: once Aayush's constellation has formed, its five stars shoot
// across and strike the opponent. Coordinates are Sage's 560 x 1000 rig pixels.

const SAGE_STARS = [{ x: 374, y: 168 }, { x: 430, y: 121 }, { x: 504, y: 155 }, { x: 474, y: 211 }, { x: 414, y: 202 }];
/** Sage's right edge, floor and rig width in rig pixels. */
const SAGE_FIGURE = { right: 500, floor: 1000, width: 560 };
export const SAGE_STRIKE = { launch: 1760, stagger: 50, flight: 230 } as const;
/** Where each star lands on the opponent, from their chest, scattered over the upper body. */
const SAGE_HITS = [{ x: -24, y: -70 }, { x: 22, y: -150 }, { x: 30, y: 10 }, { x: -30, y: 60 }, { x: 4, y: -20 }];

function sageStrike(canvas: SkCanvas, t: number, view: View) {
  'worklet';
  const violet = '#A78CFF', core = '#F6F0FF', opponent = opponentSpot(SAGE_FIGURE.right, SAGE_FIGURE.floor, view);
  for (let i = 0; i < SAGE_STARS.length; i++) {
    const star = SAGE_STARS[i], l = t - SAGE_STRIKE.launch - i * SAGE_STRIKE.stagger;
    if (l < 0) continue;
    const target = { x: opponent.x + SAGE_HITS[i].x, y: opponent.chest + SAGE_HITS[i].y };
    const at = (u: number) => ({ x: star.x + (target.x - star.x) * u * u, y: star.y + (target.y - star.y) * u * u });
    if (l < SAGE_STRIKE.flight) {
      const u = l / SAGE_STRIKE.flight, tail = Math.max(0, u - .35);
      let prev = at(tail);
      for (let j = 1; j <= 10; j++) {
        const point = at(tail + (u - tail) * j / 10), w = j / 10;
        line(canvas, prev, point, 16 * w, violet, .6 * w, 5);
        line(canvas, prev, point, 5 * w, core, w);
        prev = point;
      }
      glow(canvas, prev.x, prev.y, 18, violet, 1);
      dot(canvas, prev.x, prev.y, 5, core, 1);
    } else hit(canvas, target, 26, violet, core, (l - SAGE_STRIKE.flight) / 400);
  }
  const p = span(t, SAGE_STRIKE.launch + 4 * SAGE_STRIKE.stagger + SAGE_STRIKE.flight, 2500);
  if (p > 0 && p < 1) glow(canvas, opponent.x, opponent.chest, 60 + 120 * easeOut(p), violet, .7 * (1 - p));
}

/** One frame of the strike at `t` ms into Sage's signature (-1 outside it), facing `direction`. */
export function drawSageStrike(canvas: SkCanvas, t: number, view: View, direction: Facing = 1) {
  'worklet';
  if (t < SAGE_STRIKE.launch) return;
  const seen = beginFacing(canvas, direction, SAGE_FIGURE.width / 2, view);
  sageStrike(canvas, t, seen);
  endFacing(canvas, direction);
}
