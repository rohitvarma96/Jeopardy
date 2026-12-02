import { afterEach, expect, jest, test } from '@jest/globals';
import { FilterMode, MipmapMode, Skia, type SkCanvas, type SkImage } from '@shopify/react-native-skia';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, AppState } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import Brawlers from '../app/(tabs)/brawlers';
import Matchmaking from '../app/battle/matchmaking';
import { HOME_RIG_SOURCES } from '../src/components/world/HomeRigPaint';
import { drawHomeRigAttack, drawNightbladeAttack, drawSageStrike, opponentSpot } from '../src/components/world/attack-fx';
import {
  HOME_RIG_ART, HOME_RIG_COMMON, HOME_RIG_FIGHTERS, HOME_RIG_SPECS, apply, homeRigBodyPoint, homeRigDuration, homeRigInput,
  homeRigLayout, homeRigPose, homeRigSprites, homeRigTransforms, type HomeRigClip, type HomeRigFighter, type HomeRigPose,
} from '../src/components/world/home-rig';
import { NIGHTBLADE_ART, NIGHTBLADE_DURATIONS, nightbladePose } from '../src/components/world/nightblade-performance';
import { getFighter } from '../src/data/fighters';
import { useMatchSetupStore } from '../src/features/match-setup/store';
import { MATCH_RULES } from '../src/game/rules';
import { usePlayerStore } from '../src/store/player-store';

const { readFileSync } = jest.requireActual<{ readFileSync: (path: string) => Uint8Array }>('node:fs');
const { createHash } = jest.requireActual<{
  createHash: (algorithm: string) => { update: (bytes: Uint8Array) => { digest: (encoding: 'hex') => string } };
}>('node:crypto');
const SAMPLING = { filter: FilterMode.Linear, mipmap: MipmapMode.None };
const CLIPS: HomeRigClip[] = ['idle', 'arrival', 'acknowledge', 'focus', 'signature', 'recover', 'ready'];
/** Interior joint cores in reference px: neck under the head cut, the elbow joint, and (Bastion) the shield grip. */
const CORES: Record<HomeRigFighter, { left: number; top: number; right: number; bottom: number }[]> = {
  sylva: [{ left: 122, top: 71, right: 130, bottom: 77 }, { left: 182, top: 162, right: 188, bottom: 168 }],
  titan: [{ left: 135, top: 57, right: 143, bottom: 63 }, { left: 30, top: 174, right: 46, bottom: 180 }, { left: 30, top: 262, right: 50, bottom: 270 }],
  ember: [{ left: 136, top: 64, right: 144, bottom: 70 }, { left: 198, top: 160, right: 204, bottom: 168 }],
  frost: [{ left: 110, top: 59, right: 118, bottom: 65 }, { left: 172, top: 164, right: 180, bottom: 172 }],
};

const initialState = AppState.currentState;
const mockRouter = { navigate: jest.fn(), push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    Stack: { Screen: () => null },
    useRouter: () => mockRouter,
    useFocusEffect: (callback: () => void | (() => void)) => useEffect(callback, [callback]),
  };
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); AppState.currentState = initialState; });

const root = (fighter: HomeRigFighter) => `assets/images/fighters/home/${fighter}`;

function decode(path: string) {
  const data = Skia.Data.fromBytes(readFileSync(path));
  try {
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) throw new Error(`Unable to decode ${path}.`);
    return image;
  } finally { data.dispose(); }
}

function rgba(image: SkImage) {
  const pixels = image.readPixels();
  if (!(pixels instanceof Uint8Array)) throw new Error('Expected 8-bit pixels.');
  return pixels;
}

/** Render a pose through the real atlas and the same RSXforms the game uses, at `scale` px per stage px. */
function renderPose(fighter: HomeRigFighter, atlas: SkImage, pose: HomeRigPose, scale: number) {
  const { stage } = HOME_RIG_ART[fighter];
  const width = Math.round(stage.width * scale), height = Math.round(stage.height * scale);
  const surface = Skia.Surface.MakeOffscreen(width, height);
  if (!surface) throw new Error('No offscreen surface.');
  const paint = Skia.Paint();
  try {
    const sprites = homeRigSprites(fighter, pose);
    surface.getCanvas().clear(Skia.Color('transparent'));
    surface.getCanvas().drawAtlas(atlas, sprites.map(s => s.rect),
      sprites.map(s => Skia.RSXform(s.a * scale, s.b * scale, s.x * scale, s.y * scale)), paint, undefined, undefined, SAMPLING);
    const image = surface.makeImageSnapshot();
    try { return { pixels: rgba(image), width }; } finally { image.dispose(); }
  } finally { paint.dispose(); surface.dispose(); }
}

function samples(fighter: HomeRigFighter, clip: HomeRigClip) {
  const ms = homeRigDuration(fighter, clip);
  return [...new Set([0, ms, ...Array.from({ length: Math.floor(ms / 50) + 1 }, (_, i) => i * 50)])];
}

test.each(HOME_RIG_FIGHTERS)('%s: the fingerprinted atlas decodes at its manifest size with separate, padded parts', fighter => {
  const art = HOME_RIG_ART[fighter] as typeof HOME_RIG_ART[HomeRigFighter] & { atlasSha256: string; sourceSha256: string };
  expect(createHash('sha256').update(readFileSync(`${root(fighter)}/atlas.png`)).digest('hex')).toBe(art.atlasSha256);
  expect(createHash('sha256').update(readFileSync(`assets/images/fighters/human/${fighter}.png`)).digest('hex')).toBe(art.sourceSha256);
  const atlas = decode(`${root(fighter)}/atlas.png`);
  try {
    expect([atlas.width(), atlas.height()]).toEqual([art.width, art.height]);
    const pixels = rgba(atlas);
    const parts = Object.values(art.parts);
    for (const [i, { rect }] of parts.entries()) {
      expect(rect.x).toBeGreaterThanOrEqual(3);
      expect(rect.y).toBeGreaterThanOrEqual(3);
      expect(rect.x + rect.width).toBeLessThanOrEqual(art.width - 3);
      expect(rect.y + rect.height).toBeLessThanOrEqual(art.height - 3);
      expect(pixels[((rect.y - 1) * art.width + rect.x) * 4 + 3]).toBe(0);
      for (const { rect: next } of parts.slice(i + 1)) {
        expect(rect.x + rect.width <= next.x || next.x + next.width <= rect.x ||
          rect.y + rect.height <= next.y || next.y + next.height <= rect.y).toBe(true);
      }
    }
    // Three real face drawings, not one head reused: eyelids differ from neutral.
    const heads = ['neutral', 'blink', 'narrow'].map(face => art.parts[`head-${face}`].rect);
    const crop = ({ x, y, width, height }: typeof heads[number]) =>
      Array.from({ length: height }, (_, row) => pixels.slice(((y + row) * art.width + x) * 4, ((y + row) * art.width + x + width) * 4));
    const [neutral, blink, narrow] = heads.map(crop);
    expect(blink.some((row, i) => row.some((value, j) => value !== neutral[i][j]))).toBe(true);
    expect(narrow.some((row, i) => row.some((value, j) => value !== neutral[i][j]))).toBe(true);
  } finally { atlas.dispose(); }
});

test.each(HOME_RIG_FIGHTERS)('%s: the live rest drawn from the atlas is the shipped poster', fighter => {
  const art = HOME_RIG_ART[fighter];
  const atlas = decode(`${root(fighter)}/atlas.png`), poster = decode(`${root(fighter)}/rest.png`);
  try {
    expect([poster.width(), poster.height()]).toEqual([art.stage.width * art.pixelRatio, art.stage.height * art.pixelRatio]);
    const { pixels } = renderPose(fighter, atlas, HOME_RIG_SPECS[fighter].rest, art.pixelRatio);
    const expected = rgba(poster);
    let worst = 0, total = 0;
    for (let i = 0; i < expected.length; i += 4) {
      // Compare premultiplied colour: straight-alpha RGB under near-zero alpha is not visible.
      for (let c = 0; c < 3; c++) {
        const diff = Math.abs(pixels[i + c] * pixels[i + 3] - expected[i + c] * expected[i + 3]) / 255;
        worst = Math.max(worst, diff); total += diff;
      }
      worst = Math.max(worst, Math.abs(pixels[i + 3] - expected[i + 3]));
    }
    expect(worst).toBeLessThanOrEqual(3);
    expect(total / expected.length).toBeLessThan(.05);
  } finally { atlas.dispose(); poster.dispose(); }
});

test.each(HOME_RIG_FIGHTERS)('%s: neck, elbow and grip joints stay closed through every clip and face', fighter => {
  const art = HOME_RIG_ART[fighter];
  const source = decode(`assets/images/fighters/human/${fighter}.png`), atlas = decode(`${root(fighter)}/atlas.png`);
  try {
    const painting = rgba(source);
    for (const core of CORES[fighter]) {
      for (let y = core.top; y < core.bottom; y++) {
        for (let x = core.left; x < core.right; x++) expect(painting[(y * art.stage.width + x) * 4 + 3]).toBe(255);
      }
    }
    let worst = 255, frames = 0;
    for (const clip of CLIPS) {
      for (const t of samples(fighter, clip)) {
        for (const face of ['neutral', 'blink', 'narrow'] as const) {
          if (face !== 'neutral' && t % 200 !== 0) continue;
          const pose = { ...homeRigPose(fighter, clip, t, HOME_RIG_SPECS[fighter].prepare / 2), face };
          const { pixels, width } = renderPose(fighter, atlas, pose, art.pixelRatio);
          frames++;
          for (const core of CORES[fighter]) {
            for (let y = core.top * art.pixelRatio; y < core.bottom * art.pixelRatio; y++) {
              for (let x = core.left * art.pixelRatio; x < core.right * art.pixelRatio; x++) worst = Math.min(worst, pixels[(y * width + x) * 4 + 3]);
            }
          }
        }
      }
    }
    expect(frames).toBeGreaterThan(100);
    expect(worst).toBeGreaterThanOrEqual(250);
  } finally { source.dispose(); atlas.dispose(); }
});

/** The prop's visibly painted pixels (alpha > 40), every second pixel, in rest stage coordinates. */
function propPixels(fighter: HomeRigFighter) {
  const art = HOME_RIG_ART[fighter], { rect, position } = art.parts.prop;
  const atlas = decode(`${root(fighter)}/atlas.png`);
  try {
    const pixels = rgba(atlas), points: { x: number; y: number }[] = [];
    for (let v = 0; v < rect.height; v += 2) {
      for (let u = 0; u < rect.width; u += 2) {
        if (pixels[((rect.y + v) * art.width + rect.x + u) * 4 + 3] > 40) {
          points.push({ x: position.x + u / art.pixelRatio, y: position.y + v / art.pixelRatio });
        }
      }
    }
    return points;
  } finally { atlas.dispose(); }
}

test.each(HOME_RIG_FIGHTERS)('%s: clips are finite, settle on the exact rest, loop seamlessly and never move the base', fighter => {
  const spec = HOME_RIG_SPECS[fighter], art = HOME_RIG_ART[fighter];
  const rest = spec.rest, painted = propPixels(fighter);
  expect(painted.length).toBeGreaterThan(200);
  for (const clip of CLIPS) {
    for (const t of samples(fighter, clip)) {
      const pose = homeRigPose(fighter, clip, t, spec.prepare);
      for (const value of Object.values(pose)) if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
      expect(homeRigTransforms(fighter, pose).base).toEqual({ a: 1, b: 0, x: 0, y: 0 });
      expect(Math.abs(pose.headTurn)).toBeLessThanOrEqual(.035);
      expect(Math.abs(pose.arm)).toBeLessThanOrEqual(.08);
      // Every painted prop pixel stays on stage horizontally and never leaves the top.
      if (t % 100 === 0) {
        const prop = homeRigTransforms(fighter, pose).prop;
        let left = Infinity, right = -Infinity, top = Infinity;
        for (const point of painted) {
          const p = apply(prop, point);
          left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y);
        }
        expect(left).toBeGreaterThanOrEqual(-4);
        expect(right).toBeLessThanOrEqual(art.stage.width + 4);
        expect(top).toBeGreaterThanOrEqual(0);
      }
    }
  }
  for (const clip of ['arrival', 'acknowledge', 'signature'] as const) {
    expect({ clip, end: homeRigPose(fighter, clip, homeRigDuration(fighter, clip)) }).toEqual({ clip, end: rest });
    expect({ clip, start: homeRigPose(fighter, clip, 0) }).toEqual({ clip, start: rest });
  }
  expect(homeRigPose(fighter, 'idle', 0)).toEqual(rest);
  expect(homeRigPose(fighter, 'idle', HOME_RIG_COMMON.idle)).toEqual(rest);
  // A single blink in the quiet idle.
  const blinks = samples(fighter, 'idle').filter(t => homeRigPose(fighter, 'idle', t).face === 'blink');
  expect(blinks.length).toBeGreaterThan(0);
  expect(Math.max(...blinks) - Math.min(...blinks)).toBeLessThan(100);
  // Hold reaches exactly the prepared signature pose; recovery starts where the hold left off.
  expect(homeRigPose(fighter, 'focus', spec.prepare)).toEqual(homeRigPose(fighter, 'signature', spec.prepare));
  expect(homeRigPose(fighter, 'recover', 0, 200)).toEqual(homeRigPose(fighter, 'signature', 200));
  expect(homeRigPose(fighter, 'recover', HOME_RIG_COMMON.recover, 200)).toEqual(rest);
  // Ready ends on its own held pose, eyes set.
  expect(homeRigPose(fighter, 'ready', HOME_RIG_COMMON.ready).face).toBe('narrow');
  // Effects off, the signature still acts: eyes, arm and prop all move.
  const mid = homeRigPose(fighter, 'signature', spec.prepare + 300);
  expect(mid.face).toBe('narrow');
  expect(Math.abs(mid.headTurn)).toBeGreaterThan(.01);
  expect(Math.abs(mid.arm) + Math.abs(mid.armLift) / 100).toBeGreaterThan(.01);
  expect(Math.abs(mid.propX) + Math.abs(mid.propY) + Math.abs(mid.propSpin) + Math.abs(mid.propScale - 1)).toBeGreaterThan(.02);
});

test.each([[300, 240], [350, 480], [260, 100], [900, 600], [333, 517]])('every home rig fits a %s x %s stage, bottom-locked', (width, height) => {
  for (const fighter of HOME_RIG_FIGHTERS) {
    const { stage } = HOME_RIG_ART[fighter];
    const layout = homeRigLayout(fighter, width, height);
    const art = Math.min(height - 4, width * 1.65);
    expect(layout.scale).toBeCloseTo(Math.min(art / stage.height, width / stage.width), 9);
    expect(layout.left).toBeGreaterThanOrEqual(0);
    expect(layout.left + stage.width * layout.scale).toBeLessThanOrEqual(width + 1e-9);
    expect(layout.top + stage.height * layout.scale).toBeCloseTo(height, 9);
  }
});

/**
 * Opaque-enough pixels drawn by an attack frame, on a canvas with room round the stage, and how many
 * of them lie right of `beyond` (stage x): where the imaginary opponent stands.
 */
function lit(draw: (canvas: SkCanvas) => void, beyond = Infinity) {
  const surface = Skia.Surface.MakeOffscreen(760, 640);
  if (!surface) throw new Error('No offscreen surface.');
  try {
    surface.getCanvas().clear(Skia.Color('transparent'));
    surface.getCanvas().translate(240, 80);
    draw(surface.getCanvas());
    const image = surface.makeImageSnapshot();
    try {
      const pixels = rgba(image);
      let count = 0, right = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] <= 24) continue;
        count++;
        if (((i - 3) / 4) % 760 - 240 > beyond) right++;
      }
      return beyond === Infinity ? count : right;
    } finally { image.dispose(); }
  } finally { surface.dispose(); }
}

const ATTACK_BEATS: Record<HomeRigFighter, number[]> = {
  sylva: [400, 720, 820, 1000, 1500, 1820],
  titan: [300, 1000, 1150, 1500, 2000],
  ember: [400, 900, 1100, 1300, 1700],
  frost: [300, 950, 1100, 1300, 2000],
};
/** Moments when each attack is landing on the opponent. */
const LANDING: Record<HomeRigFighter, number[]> = {
  sylva: [1050, 1250, 1450, 1900], titan: [1200, 1500, 1800], ember: [1300, 1700], frost: [1050, 1400, 1700],
};

test.each(HOME_RIG_FIGHTERS)('%s: the attack draws its effects through every beat, and nothing outside the attack', fighter => {
  const { stage } = HOME_RIG_ART[fighter], view = { left: -150, right: stage.width + 150, top: -10 };
  const frame = (clip: HomeRigClip, t: number) => lit(canvas => drawHomeRigAttack(canvas, fighter, homeRigPose(fighter, clip, t), view));
  for (const t of ATTACK_BEATS[fighter]) expect({ t, lit: frame('signature', t) > 150 }).toEqual({ t, lit: true });
  expect(frame('idle', HOME_RIG_COMMON.idle / 2)).toBe(0);
  expect(frame('signature', homeRigDuration(fighter, 'signature'))).toBe(0);
  expect(frame('recover', 200)).toBe(0);
});

test.each(HOME_RIG_FIGHTERS)('%s: the attack lands on the opponent standing to the right', fighter => {
  const { stage } = HOME_RIG_ART[fighter], view = { left: -150, right: stage.width + 150, top: -10 };
  const opponent = opponentSpot(stage.width, stage.height, view);
  expect(opponent.x).toBeGreaterThan(stage.width + 40);
  expect(opponent.x).toBeLessThan(view.right - 20);
  for (const t of LANDING[fighter]) {
    const right = lit(canvas => drawHomeRigAttack(canvas, fighter, homeRigPose(fighter, 'signature', t), view), stage.width + 20);
    expect({ t, landsRight: right > 300 }).toEqual({ t, landsRight: true });
  }
});

test('Nightblade: both crescents breathe, and Crescent Storm ignites the edge and rains blades onto the opponent', () => {
  const { stage } = NIGHTBLADE_ART, view = { left: -150, right: stage.width + 150, top: -10 };
  const frame = (clip: 'idle' | 'signature', t: number, beyond?: number) =>
    lit(canvas => drawNightbladeAttack(canvas, nightbladePose(clip, t), view), beyond);
  const rest = frame('idle', 0), breath = frame('idle', NIGHTBLADE_DURATIONS.idle / 2);
  expect(rest).toBeGreaterThan(0);
  expect(breath).toBeGreaterThan(rest);
  // The ignited blade adds to the glowing crescents; the flick is far bigger.
  expect(frame('signature', 1000)).toBeGreaterThan(breath);
  expect(frame('signature', 1220)).toBeGreaterThan(breath * 1.5);
  // The storm and the final crescent fall on the opponent, right of her.
  expect(frame('idle', 0, stage.width + 20)).toBe(0);
  for (const t of [1600, 1900, 2250, 2450]) {
    expect({ t, landsRight: frame('signature', t, stage.width + 20) > 300 }).toEqual({ t, landsRight: true });
  }
  expect(frame('signature', NIGHTBLADE_DURATIONS.signature)).toBe(rest);
});

test('Astral Sage: the constellation strikes the opponent to the right', () => {
  const view = { left: -300, right: 900, top: -20 };
  const frame = (t: number) => lit(canvas => { canvas.scale(.5, .5); drawSageStrike(canvas, t, view); }, 280);
  expect(frame(-1)).toBe(0);
  expect(frame(1500)).toBe(0);
  for (const t of [2050, 2200, 2400]) expect({ t, landsRight: frame(t) > 300 }).toEqual({ t, landsRight: true });
});

test.each(HOME_RIG_FIGHTERS)('%s never stands still: the idle visibly breathes, and the body stays planted and within its limits', fighter => {
  const spec = HOME_RIG_SPECS[fighter], { stage } = HOME_RIG_ART[fighter];
  const mid = homeRigPose(fighter, 'idle', HOME_RIG_COMMON.idle / 2);
  expect(Math.abs(mid.squash)).toBeGreaterThan(.005);
  expect(Math.abs(mid.lean)).toBeGreaterThan(.003);
  expect(mid.glow - spec.rest.glow).toBeGreaterThanOrEqual(.3);
  // A prop made of light floats visibly; Bastion's shield stays in his grip.
  if (fighter === 'titan') expect(Math.abs(mid.propY)).toBe(0);
  else expect(Math.abs(mid.propY)).toBeGreaterThanOrEqual(6);
  for (const clip of CLIPS) {
    for (const t of samples(fighter, clip)) {
      const pose = homeRigPose(fighter, clip, t, spec.prepare);
      expect(pose.lift).toBeLessThanOrEqual(0);
      expect(pose.lift).toBeGreaterThanOrEqual(-16);
      expect(Math.abs(pose.lean)).toBeLessThanOrEqual(.025);
      expect(Math.abs(pose.squash)).toBeLessThanOrEqual(.05);
    }
  }
  // The feet stay where they are on the floor; a positive lean carries the head to the right.
  const lean = { ...spec.rest, lean: .02 }, feet = { x: stage.width / 2, y: stage.height };
  expect(homeRigBodyPoint(fighter, lean, feet)).toEqual(feet);
  expect(homeRigBodyPoint(fighter, lean, { x: feet.x, y: 0 }).x).toBeCloseTo(feet.x + .02 * stage.height, 6);
});

test('input: repeated taps never restart a running beat; holds continue from the prepared pose or recover', () => {
  for (const fighter of HOME_RIG_FIGHTERS) {
    const prepare = HOME_RIG_SPECS[fighter].prepare;
    expect(homeRigInput(fighter, 'idle', 0, 'tap')).toMatchObject({ clip: 'signature', offset: 0 });
    expect(homeRigInput(fighter, 'idle', 0, 'body')).toMatchObject({ clip: 'acknowledge' });
    expect(homeRigInput(fighter, 'signature', 100, 'tap')).toBeNull();
    expect(homeRigInput(fighter, 'acknowledge', 100, 'body')).toBeNull();
    expect(homeRigInput(fighter, 'ready', 0, 'tap')).toBeNull();
    expect(homeRigInput(fighter, 'focus', prepare, 'release')).toMatchObject({ clip: 'signature', offset: prepare });
    expect(homeRigInput(fighter, 'focus', prepare / 2, 'release')).toMatchObject({ clip: 'recover', from: prepare / 2 });
    expect(homeRigInput(fighter, 'focus', prepare, 'cancel')).toMatchObject({ clip: 'recover', from: prepare });
  }
});

function rigArt() {
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const atlases = new Map(HOME_RIG_FIGHTERS.map(id => [HOME_RIG_SOURCES[id].atlas, new Uint8Array(readFileSync(`${root(id)}/atlas.png`))]));
  const skia = jest.requireMock<typeof import('@shopify/react-native-skia')>('@shopify/react-native-skia');
  return jest.spyOn(skia, 'loadData').mockImplementation(async (source, decoder) => {
    const bytes = atlases.get(source as number);
    if (!bytes) throw new Error('Unexpected atlas source.');
    return decoder(skia.Skia.Data.fromBytes(bytes));
  });
}

test.each(HOME_RIG_FIGHTERS)('%s performs in the hangar: acknowledge, signature, hold/release and early recovery, without saving', async fighter => {
  jest.useFakeTimers();
  rigArt();
  const timing = jest.spyOn(Reanimated, 'withTiming');
  const { name } = getFighter(fighter), spec = HOME_RIG_SPECS[fighter];
  await usePlayerStore.getState().hydrate();
  const before = usePlayerStore.getState();
  await render(<Brawlers />);
  await fireEvent.press(screen.getByRole('radio', { name }));
  const advance = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  await advance(0);
  expect(screen.getByTestId(`${fighter}-performance`)).toBeTruthy();
  expect(screen.getAllByTestId('arena-living-canvas')).toHaveLength(1);
  await advance(HOME_RIG_COMMON.arrival);
  await fireEvent.press(screen.getByRole('button', { name: `Acknowledge ${name}` }));
  expect(timing).toHaveBeenLastCalledWith(HOME_RIG_COMMON.acknowledge, expect.objectContaining({ duration: HOME_RIG_COMMON.acknowledge }));
  await advance(HOME_RIG_COMMON.acknowledge);
  await fireEvent.press(screen.getByRole('button', { name: `Attack: ${spec.signature}` }));
  expect(timing).toHaveBeenLastCalledWith(spec.clips.signature.ms, expect.objectContaining({ duration: spec.clips.signature.ms }));
  expect(screen.getByText(spec.signature)).toBeTruthy();
  const calls = timing.mock.calls.length;
  await fireEvent.press(screen.getByRole('button', { name: `Attack: ${spec.signature}` }));
  expect(timing).toHaveBeenCalledTimes(calls);
  await advance(spec.clips.signature.ms);
  const prop = screen.getByRole('button', { name: `Interact with ${name}'s ${spec.prop}` });
  const point = { nativeEvent: { pageX: 100, pageY: 100, locationX: 24, locationY: 24 } };
  await fireEvent(prop, 'pressIn', point);
  await fireEvent(prop, 'longPress', point);
  await advance(spec.prepare);
  await fireEvent(prop, 'pressOut', point);
  expect(timing).toHaveBeenLastCalledWith(spec.clips.signature.ms, expect.objectContaining({ duration: spec.clips.signature.ms - spec.prepare }));
  await advance(spec.clips.signature.ms);
  await fireEvent(prop, 'pressIn', point);
  await fireEvent(prop, 'longPress', point);
  await advance(60);
  await fireEvent(prop, 'pressOut', point);
  expect(timing).toHaveBeenLastCalledWith(HOME_RIG_COMMON.recover, expect.objectContaining({ duration: HOME_RIG_COMMON.recover }));
  // Showcase: left alone, the Brawler breathes once and attacks by itself, then breathes again.
  await advance(HOME_RIG_COMMON.recover);
  expect(timing).toHaveBeenLastCalledWith(HOME_RIG_COMMON.idle, expect.objectContaining({ duration: HOME_RIG_COMMON.idle }));
  await advance(HOME_RIG_COMMON.idle);
  expect(timing).toHaveBeenLastCalledWith(spec.clips.signature.ms, expect.objectContaining({ duration: spec.clips.signature.ms }));
  await advance(spec.clips.signature.ms);
  expect(timing).toHaveBeenLastCalledWith(HOME_RIG_COMMON.idle, expect.objectContaining({ duration: HOME_RIG_COMMON.idle }));
  expect(usePlayerStore.getState()).toBe(before);
});

test('reduced motion parks a home rig on its poster; a missing atlas offers retry; acquisition never waits for the ready cue', async () => {
  jest.useFakeTimers();
  const load = rigArt();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await usePlayerStore.getState().hydrate();
  const view = await render(<Brawlers />);
  load.mockRejectedValueOnce(new Error('Missing image'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Iron Bastion' }));
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(screen.getByRole('image', { name: 'Iron Bastion artwork' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Retry Iron Bastion animation' }));
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getAllByTestId('arena-living-canvas')).toHaveLength(1);
  await act(() => usePlayerStore.setState(state => ({ settings: { ...state.settings, reducedMotion: true } })));
  expect(screen.queryByTestId('arena-living-canvas')).toBeNull();
  expect(screen.getByRole('image', { name: 'Iron Bastion artwork' })).toBeTruthy();
  await view.unmount();

  // Ember owned and equipped, as the account's progression would show it (saving is tested elsewhere).
  usePlayerStore.setState(state => ({
    settings: { ...state.settings, reducedMotion: false }, collectionIds: [...state.collectionIds, 'fighter:ember'], fighterId: 'ember',
  }));
  useMatchSetupStore.getState().beginSetup('practice');
  load.mockImplementationOnce(() => new Promise(() => {}));
  await render(<Matchmaking />);
  expect(screen.getByTestId('ember-deployment')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Attack: Solar Lance' })).toBeNull();
  await act(async () => { await jest.advanceTimersByTimeAsync(MATCH_RULES.mockSearchMs); });
  expect(useMatchSetupStore.getState().match).not.toBeNull();
});
