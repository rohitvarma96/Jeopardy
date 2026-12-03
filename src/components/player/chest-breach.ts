import type { ChestFamily } from '../../assets/chests';
import { CHEST_PRESENTATION_MS } from './chest-motion';

export const CHEST_BREACH = {
  field: { width: 615, height: 300, closedHeight: 300, mouth: { x: 300, y: 169 }, frontY: 188 },
  arc: { width: 615, height: 310, closedHeight: 310, mouth: { x: 310, y: 161 }, frontY: 186 },
  overdrive: { width: 615, height: 310, closedHeight: 310, mouth: { x: 300, y: 144 }, frontY: 169 },
  sovereign: { width: 615, height: 358, closedHeight: 358, mouth: { x: 306, y: 141 }, frontY: 165 },
} as const satisfies Record<ChestFamily, {
  width: number; height: number; closedHeight: number; mouth: { x: number; y: number }; frontY: number;
}>;
export type BreachGeometry = (typeof CHEST_BREACH)[ChestFamily];
const RUPTURE_MS = 1375;
export const VAPOR_FLOW = { width: 168, height: 144, columns: 6, frames: 36, frameMs: 42, mouthY: .81 } as const;

function ramp(time: number, from: number, to: number) {
  'worklet';
  const t = Math.max(0, Math.min(1, (time - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function breachFrame(progress: number) {
  'worklet';
  const t = Math.max(0, Math.min(1, progress)) * CHEST_PRESENTATION_MS;
  const release = ramp(t, 1250, 1500);
  const motionTime = t >= 1000 && t < 1250 ? 1000 : t >= 1250 ? t - 250 : t;
  return {
    phase: t < 350 ? 'isolate' : t < 1000 ? 'pressure' : t < 1250 ? 'hold'
      : t < 1500 ? 'rupture' : t < 2200 ? 'volume' : t < 2650 ? 'emerge' : t < 3200 ? 'receipt' : 'complete',
    time: motionTime,
    grade: ramp(t, 0, 350) * (1 - ramp(t, 2700, 3200)) * .88,
    copy: 1 - ramp(t, 0, 350),
    push: 1 + ramp(t, 0, 1000) * .08 * (1 - ramp(t, 1500, 2650)),
    seam: ramp(t, 150, 850) * (1 - release),
    shell: 1 - ramp(t, 0, 350) * (1 - release) * .5,
    opened: t >= RUPTURE_MS,
    chest: 1 - ramp(t, 2150, 2630),
    reward: ramp(t, 2200, 2650),
    rewardLight: ramp(t, 2180, 2370) * (1 - ramp(t, 2500, 2820)),
    receipt: ramp(t, 2650, 2980),
    impulse: t >= 1300 && t < 1460 ? Math.sin((t - 1300) / 160 * Math.PI) * 2 : 0,
  };
}

export function breachLayout(width: number, height: number, geometry: BreachGeometry, fullStage = false) {
  'worklet';
  const scale = fullStage ? Math.min(width * .84 / geometry.width, height * .36 / geometry.height)
    : Math.min(width / geometry.width, height / geometry.height);
  const x = (width - geometry.width * scale) / 2;
  const y = fullStage ? height * .35 + (height * .36 - geometry.height * scale) / 2 : (height - geometry.height * scale) / 2;
  return { scale, x, y, floor: y + geometry.height * scale };
}

export function containmentMouth(progress: number, width: number, height: number, geometry: BreachGeometry, fullStage = true) {
  'worklet';
  const f = breachFrame(progress), fit = breachLayout(width, height, geometry, fullStage);
  return {
    x: width / 2 + (geometry.mouth.x - geometry.width / 2) * fit.scale * f.push,
    y: fit.floor + (geometry.mouth.y - geometry.height) * fit.scale * f.push + f.impulse,
    rimY: fit.floor + (geometry.frontY - geometry.height) * fit.scale * f.push + f.impulse,
  };
}

export function containmentFlow(progress: number) {
  'worklet';
  const age = Math.max(0, Math.min(1, progress)) * CHEST_PRESENTATION_MS - RUPTURE_MS;
  const last = VAPOR_FLOW.frames - 1;
  const frame = Math.max(0, Math.min(last, age / VAPOR_FLOW.frameMs));
  const lower = Math.floor(frame);
  const upper = Math.min(last, lower + 1);
  return {
    lower,
    upper,
    mix: frame - lower,
    opacity: age > 0 && frame < last ? 1 : 0,
  };
}

export function vaporProjection(progress: number, width: number, height: number, geometry: BreachGeometry, fullStage: boolean) {
  'worklet';
  const fit = breachLayout(width, height, geometry, fullStage);
  const mouth = containmentMouth(progress, width, height, geometry, fullStage);
  const span = geometry.width * fit.scale * 1.26;
  const rise = span * .90;
  return { left: mouth.x - span / 2, top: mouth.y - rise * VAPOR_FLOW.mouthY, span, rise };
}

export const CONTAINMENT_VAPOR_SHADER = `
uniform shader vapor;
uniform float2 cell;
uniform float columns;
uniform float lower;
uniform float upper;
uniform float blend;
uniform float nearLayer;
float2 tile(float index) {
  return float2(mod(index, columns), floor(index / columns)) * cell;
}
half4 main(float2 p) {
  float2 sampleAt = clamp(p, float2(.5), cell - .5);
  half3 field = mix(vapor.eval(tile(lower) + sampleAt).rgb, vapor.eval(tile(upper) + sampleAt).rgb, half(blend));
  half alpha = mix(field.r * .76, field.g * .91, half(nearLayer));
  half3 cold = mix(half3(.14, .21, .29), half3(.28, .34, .41), half(nearLayer));
  half3 light = mix(half3(.68, .78, .87), half3(.86, .91, .94), half(nearLayer));
  half3 rgb = mix(cold, light, smoothstep(half(.12), half(.89), field.b));
  return half4(rgb * alpha, alpha);
}`;
