import type { FighterId } from '../../game/types/fighter';

/** The knockout: the fragments have settled by KO_END_MS, the body is gone by KO_BODY_END_MS. */
export const KO_END_MS = 1300;
export const KO_BODY_END_MS = 850;
export const KO_HOLD_MS = 80;

/**
 * The loser's knockout takes the winner's element (`by`):
 *
 * | Winner | Knockout |
 * | --- | --- |
 * | frost | freezes from the feet up, then shatters into falling shards |
 * | ember | burns away bottom to top with rising embers |
 * | arcane | breaks into star motes that streak upward |
 * | shadow | splits along a red X and fades to shadow |
 * | sylva | scatters into drifting leaves |
 * | titan | lifted by gold light and dissolved |
 *
 * Without a winner it is the plain signal dissolve.
 */
export const KO_STYLE: Record<FighterId, number> = { frost: 1, ember: 2, arcane: 3, shadow: 4, sylva: 5, titan: 6 };

function span(time: number, from: number, to: number) {
  'worklet';
  return Math.max(0, Math.min(1, (time - from) / (to - from)));
}

/**
 * The dissolving body at `time` ms after the blow: `progress` of the dissolve, the body's
 * `opacity`, the glowing `edge`, the floor `shadow`, a `wash` toward the element (ice, shadow, gold)
 * and a `lift` (rig units, up is negative).
 */
export function koFrame(time: number, motion = true, by: FighterId | null = null) {
  'worklet';
  if (!motion) return { progress: 1, opacity: 0, edge: 0, shadow: 0, wash: 0, lift: 0 };
  let progress = span(time, 220, 760), wash = 0, lift = 0;
  if (by === 'frost') { wash = span(time, 60, 340); progress = span(time, 380, 760); }
  else if (by === 'ember') progress = span(time, 120, 800);
  else if (by === 'arcane') progress = span(time, 200, 780);
  else if (by === 'shadow') { progress = span(time, 100, 640); wash = span(time, 240, 800); }
  else if (by === 'sylva') progress = span(time, 160, 800);
  else if (by === 'titan') {
    wash = span(time, 40, 320); progress = span(time, 260, 800);
    const rise = span(time, 80, 820);
    lift = -46 * rise * rise * (3 - 2 * rise);
  }
  const alive = time < KO_BODY_END_MS;
  return {
    progress, wash, lift,
    opacity: alive ? 1 : 0,
    edge: time >= KO_HOLD_MS && alive ? Math.min(1, (time - KO_HOLD_MS) / 100) : 0,
    shadow: Math.max(0, 1 - Math.max(0, time - 220) / 750),
  };
}

/**
 * One fragment of the knockout, `time` ms after the blow: where it has drifted from its anchor
 * (rig units), how visible, its size, turn and `stretch` (a streak along its travel).
 */
export function koFragment(time: number, index: number, by: FighterId | null = null) {
  'worklet';
  const lane = Math.sin(index * 2.399), size = .8 + index % 3 * .15;
  const fade = (q: number) => q > 0 && q < 1 ? Math.min(1, q * 6) * (1 - q * q) : 0;
  if (by === 'frost') {
    // Shards burst from the shatter and fall.
    const q = span(time, 360 + (index % 6) * 12, 960 + (index % 6) * 12);
    return { x: lane * 46 * q, y: -26 * q + 190 * q * q, opacity: fade(q), scale: size * 1.3, rotation: index * .7 + q * (index % 2 ? 4 : -4), stretch: 1 };
  }
  if (by === 'ember') {
    // Embers rise and flicker.
    const q = span(time, 150 + (index % 8) * 30, 950 + (index % 8) * 30);
    return { x: lane * 16 * q + Math.sin(q * 9 + index) * 7 * q, y: -(70 + index % 7 * 16) * q, opacity: fade(q) * (.7 + .3 * Math.sin(time * .05 + index)), scale: size * (1 - q * .6), rotation: 0, stretch: 1 };
  }
  if (by === 'arcane') {
    // Star motes streak upward, faster and faster.
    const q = span(time, 220 + (index % 6) * 20, 820 + (index % 6) * 20);
    return { x: lane * 18 * q, y: -(130 + index % 5 * 34) * q * q, opacity: fade(q), scale: size * 1.1, rotation: 0, stretch: 1 + 2.4 * q };
  }
  if (by === 'shadow') {
    // Shadow wisps drift out and swell as they fade.
    const q = span(time, 140 + (index % 6) * 20, 1040 + (index % 6) * 20);
    return { x: lane * 54 * q, y: -(12 + index % 5 * 9) * q, opacity: fade(q) * .9, scale: size * (1 + q * .9), rotation: index * .9 + q * .6, stretch: 1 };
  }
  if (by === 'sylva') {
    // Leaves drift away on a breeze, swaying as they fall.
    const q = span(time, 180 + (index % 6) * 25, 1130 + (index % 6) * 25);
    return { x: (44 + index % 5 * 12) * q + Math.sin(q * 6 + index) * 10, y: -22 * q + 70 * q * q, opacity: fade(q), scale: size * 1.2, rotation: index + Math.sin(q * 5 + index) * 1.2, stretch: 1 };
  }
  if (by === 'titan') {
    // Gold motes lift slowly with the light.
    const q = span(time, 260 + (index % 6) * 20, 1160 + (index % 6) * 20);
    return { x: lane * 22 * q, y: -(84 + index % 5 * 16) * q, opacity: fade(q), scale: size * (1 - q * .4), rotation: index * .7, stretch: 1 };
  }
  const q = Math.max(0, (time - 320 - (index % 6) * 16) / 520);
  return {
    x: lane * 32 * q,
    y: -(32 + index % 7 * 7) * q,
    opacity: q > 0 && q < 1 ? Math.sin(q * Math.PI) * (1 - q) * 1.5 : 0,
    scale: size * (1 - Math.min(1, q) * .5),
    rotation: index * .7 + q * (index % 2 ? 1 : -1),
    stretch: 1,
  };
}

function hash(x: number, y: number, seed: number) {
  'worklet';
  x = x * 123.34 - Math.floor(x * 123.34);
  y = y * 345.45 - Math.floor(y * 345.45);
  const dot = x * (x + 34.345 + seed) + y * (y + 34.345 + seed);
  const value = (x + dot) * (y + dot);
  return value - Math.floor(value);
}

function noise(x: number, y: number, seed: number) {
  'worklet';
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash(ix, iy, seed) * (1 - u) + hash(ix + 1, iy, seed) * u) * (1 - v)
    + (hash(ix, iy + 1, seed) * (1 - u) + hash(ix + 1, iy + 1, seed) * u) * v;
}

/** CPU study/test counterpart of the GPU shader's source-local threshold field. */
export function dissolveField(x: number, y: number, seed: number) {
  'worklet';
  return noise(x * 19, y * 31, seed) * .65 + noise(x * 41, y * 67, seed) * .15 + y * .2;
}

/**
 * The knockout dissolve, drawn over the painting. `style` is KO_STYLE of the winner (0: the plain
 * signal dissolve): it picks the order the paint goes in (`field`) and the look of what remains
 * (`wash` toward `tint`: ice, shadow or gold light). `accent` colours the burning rim.
 */
export const SIGNAL_DISSOLVE_SHADER = `
uniform shader artwork;
uniform float2 dimensions;
uniform float progress;
uniform float edge;
uniform float3 accent;
uniform float seed;
uniform float style;
uniform float wash;
uniform float3 tint;
float hash(float2 p) {
  p = fract(p * float2(123.34, 345.45));
  p += dot(p, p + 34.345 + seed);
  return fract(p.x * p.y);
}
float noise(float2 p) {
  float2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + float2(1, 0)), f.x),
    mix(hash(i + float2(0, 1)), hash(i + float2(1, 1)), f.x), f.y);
}
half4 main(float2 p) {
  half4 original = artwork.eval(p);
  if (progress <= 0.0 && edge <= 0.0 && wash <= 0.0) return original;
  if (progress >= 1.0 || original.a <= 0.0) return half4(0);
  float2 uv = p / dimensions;
  float grain = noise(uv * float2(19, 31)) * 0.65 + noise(uv * float2(41, 67)) * 0.15;
  float field = grain + uv.y * 0.2;
  half3 rgb = original.rgb;
  half luma = dot(original.rgb, half3(0.3, 0.59, 0.11));
  if (style > 0.5 && style < 1.5) {
    // Frost: ice climbs from the feet, then the frozen body shatters in shards.
    float front = 1.0 - wash * 1.15;
    float frozen = smoothstep(front - 0.05, front + 0.05, uv.y + (grain - 0.4) * 0.12);
    half3 ice = mix(half3(luma * 1.25 + 0.1) * original.a, half3(tint) * original.a, 0.55);
    rgb = mix(rgb, ice, frozen * 0.8);
    field = hash(floor(uv * float2(7.0, 12.0)) + seed * 0.01) * 0.85 + grain * 0.15;
  } else if (style > 1.5 && style < 2.5) {
    // Ember: burns from the feet up; the paint chars just ahead of the flame.
    field = (1.0 - uv.y) * 0.8 + grain * 0.35 - 0.1;
    float ahead = field - progress;
    rgb *= half(1.0 - 0.65 * (1.0 - smoothstep(0.0, 0.12, ahead)) * step(0.0, progress - 0.001));
  } else if (style > 2.5 && style < 3.5) {
    // Astral: fine star-grain, the head first, as the motes stream upward.
    field = noise(uv * float2(70, 110)) * 0.65 + uv.y * 0.35;
  } else if (style > 3.5 && style < 4.5) {
    // Shadow: splits along a red X, and what is left sinks into shadow.
    float2 c = uv - float2(0.5, 0.45);
    float d = min(abs(c.x * 1.4 - c.y), abs(c.x * 1.4 + c.y));
    field = min(1.0, d * 2.2 + grain * 0.2);
    rgb = mix(rgb, half3(tint) * original.a, wash * 0.85);
  } else if (style > 4.5 && style < 5.5) {
    // Leaves: the paint peels away on a breeze from one side.
    field = noise(uv * float2(11, 17)) * 0.7 + uv.x * 0.25 + grain * 0.1;
  } else if (style > 5.5) {
    // Gold: washed in rising light, then dissolved from the feet up.
    rgb = mix(rgb, half3(tint) * original.a + rgb * 0.4, wash * 0.55);
    field = (1.0 - uv.y) * 0.55 + grain * 0.45;
  }
  float keep = progress <= 0.0 ? 1.0 : smoothstep(progress - 0.035, progress + 0.035, field);
  float neighbourAlpha = min(min(artwork.eval(p + float2(1.5, 0)).a, artwork.eval(p - float2(1.5, 0)).a),
    min(artwork.eval(p + float2(0, 1.5)).a, artwork.eval(p - float2(0, 1.5)).a));
  float contour = max(0.0, original.a - neighbourAlpha);
  float rim = max(1.0 - smoothstep(0.0, 0.07, abs(field - progress)), contour * 0.8) * edge;
  rgb = mix(rgb, half3(accent) * original.a, rim * 0.85);
  return half4(rgb * keep, original.a * keep);
}`;
