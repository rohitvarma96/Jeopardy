import { expect, jest, test } from '@jest/globals';
import { FilterMode, MipmapMode, Skia, type SkImage } from '@shopify/react-native-skia';

import {
  NIGHTBLADE_ART as art, NIGHTBLADE_CONTACT, NIGHTBLADE_DURATIONS, NIGHTBLADE_LAYERS, NIGHTBLADE_MARKERS,
  NIGHTBLADE_TURNS, nightbladeContact, nightbladeInput, nightbladeLayer, nightbladeLayout, nightbladePose, nightbladeSprite,
  type NightbladeClip, type NightbladePart,
} from '../src/components/world/nightblade-performance';

const { readFileSync } = jest.requireActual<{ readFileSync: (path: string) => Uint8Array }>('node:fs');
const { createHash } = jest.requireActual<{
  createHash: (algorithm: string) => { update: (bytes: Uint8Array) => { digest: (encoding: 'hex') => string } };
}>('node:crypto');
const ROOT = 'assets\\images\\fighters\\home\\nightblade';
const REST = nightbladePose('idle', 0);
const PARTS = Object.keys(art.parts) as NightbladePart[];
const HEADS = PARTS.filter((part): part is Extract<NightbladePart, `head-${string}`> => part.startsWith('head-'));
const SAMPLING = { filter: FilterMode.Linear, mipmap: MipmapMode.None };
const CANONICAL = { scale: art.pixelRatio, left: 0, top: 0 };
const NECK_CORE = { left: 101, top: 62, right: 113, bottom: 70 };
const NAPE = { left: 85, top: 61, right: 98, bottom: 68 };
const MOUTH = { x: 102, y: 54 };
type Pose = ReturnType<typeof nightbladePose>;
type Sprite = ReturnType<typeof nightbladeSprite>;

function decode(filename: string) {
  const data = Skia.Data.fromBytes(readFileSync(`${ROOT}\\${filename}.png`));
  try {
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) throw new Error(`Unable to decode Nightblade ${filename}.`);
    return image;
  } finally { data.dispose(); }
}

function rgba(image: SkImage) {
  const pixels = image.readPixels();
  if (!(pixels instanceof Uint8Array)) throw new Error('Expected 8-bit rendered pixels.');
  return pixels;
}

function renderAtlas(atlas: SkImage, width: number, height: number, sprites: Sprite[]) {
  const surface = Skia.Surface.MakeOffscreen(width, height);
  if (!surface) throw new Error(`Could not allocate ${width} x ${height} proof surface.`);
  const paint = Skia.Paint();
  try {
    surface.getCanvas().clear(Skia.Color('transparent'));
    surface.getCanvas().drawAtlas(atlas, sprites.map(s => s.rect), sprites.map(s => Skia.RSXform(
      s.scale * Math.cos(s.angle), s.scale * Math.sin(s.angle), s.x, s.y)), paint, undefined, undefined, SAMPLING);
    const sample = surface.makeImageSnapshot();
    try { return rgba(sample); } finally { sample.dispose(); }
  } finally { paint.dispose(); surface.dispose(); }
}

function frames(pose: Pose, layout: ReturnType<typeof nightbladeLayout>) {
  return NIGHTBLADE_LAYERS.map(layer => nightbladeSprite(layer, pose, layout));
}

function minAlpha(pixels: Uint8Array, width: number, rect: typeof NECK_CORE, layout: typeof CANONICAL) {
  const { scale, left, top } = layout;
  const firstX = Math.ceil(left + rect.left * scale - .5), pastX = Math.ceil(left + rect.right * scale - .5);
  const firstY = Math.ceil(top + rect.top * scale - .5), pastY = Math.ceil(top + rect.bottom * scale - .5);
  if (pastX <= firstX || pastY <= firstY) throw new Error('No rendered pixels inside the registered test band.');
  let min = 255;
  for (let y = firstY; y < pastY; y++) {
    for (let x = firstX; x < pastX; x++) min = Math.min(min, pixels[(y * width + x) * 4 + 3]);
  }
  return min;
}

function landmarkError(pose: Pose, sprite: Sprite) {
  const sourcePosition = art.parts[pose.head].position;
  const dx = (MOUTH.x - sourcePosition.x) * art.pixelRatio, dy = (MOUTH.y - sourcePosition.y) * art.pixelRatio;
  const x = sprite.x + sprite.scale * (dx * Math.cos(sprite.angle) - dy * Math.sin(sprite.angle));
  const y = sprite.y + sprite.scale * (dx * Math.sin(sprite.angle) + dy * Math.cos(sprite.angle));
  return Math.hypot(x - MOUTH.x * art.pixelRatio, y - MOUTH.y * art.pixelRatio) / art.pixelRatio;
}

function clipSamples(clip: NightbladeClip) {
  const duration = NIGHTBLADE_DURATIONS[clip];
  return new Set([0, duration, ...Array.from({ length: Math.floor(duration * .06) + 1 }, (_, i) => i * 1000 / 60),
    ...(clip === 'signature' ? NIGHTBLADE_MARKERS.flatMap(m => [m.at - .01, m.at, Math.min(m.at + .01, duration)]) : [])]);
}

test('the fingerprinted atlas has non-overlapping parts and real, independently keyed green PNG states', () => {
  const bytes = readFileSync(`${ROOT}\\atlas.png`);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(art.atlasSha256);
  expect(createHash('sha256').update(readFileSync('assets\\images\\fighters\\human\\shadow.png')).digest('hex')).toBe(art.sourceSha256);
  const atlas = decode('atlas');
  try {
    expect([atlas.width(), atlas.height()]).toEqual([art.width, art.height]);
    const pixels = rgba(atlas);
    for (const [i, id] of PARTS.entries()) {
      const { plate, rect, trim } = art.parts[id];
      expect(rect.x + rect.width).toBeLessThanOrEqual(art.width);
      expect(rect.y + rect.height).toBeLessThanOrEqual(art.height);
      expect(trim.x + rect.width).toBeLessThanOrEqual(plate.width);
      expect(trim.y + rect.height).toBeLessThanOrEqual(plate.height);
      for (const otherId of PARTS.slice(i + 1)) {
        const next = art.parts[otherId].rect;
        expect(rect.x + rect.width <= next.x || next.x + next.width <= rect.x ||
          rect.y + rect.height <= next.y || next.y + next.height <= rect.y).toBe(true);
      }
      const original = decode(`plates\\${id}`);
      try {
        expect([original.width(), original.height()]).toEqual([plate.width, plate.height]);
        const px = rgba(original);
        expect([...px.slice(0, 4)]).toEqual([0, 255, 0, 255]);
        expect([...px.slice(-4)]).toEqual([0, 255, 0, 255]);
        const crop = pixels.slice(((rect.y - 1) * art.width + rect.x) * 4, ((rect.y - 1) * art.width + rect.x + 1) * 4);
        expect(crop[3]).toBe(0);
      } finally { original.dispose(); }
    }
    for (const group of ['head', 'bracerHand', 'checkingHand', 'tail'] as const) {
      const states = PARTS.filter(id => id.startsWith(`${group}-`));
      const signatures = states.map(id => createHash('sha256').update(readFileSync(`${ROOT}\\plates\\${id}.png`)).digest('hex'));
      expect(new Set(signatures).size).toBe(states.length);
    }
  } finally { atlas.dispose(); }
});

test('the real atlas has a continuous rear nape and collar core at every head view and turn; sunk heads also fail', () => {
  const atlas = decode('atlas'), rest = decode('rest');
  const width = art.stage.width * art.pixelRatio, height = art.stage.height * art.pixelRatio;
  let core = 255, rear = 255, maxLandmarkError = 0;
  try {
    for (const head of HEADS) {
      for (const glance of NIGHTBLADE_TURNS) {
        const pose = { ...REST, head, glance };
        const sprites = frames(pose, CANONICAL);
        const pixels = renderAtlas(atlas, width, height, sprites);
        core = Math.min(core, minAlpha(pixels, width, NECK_CORE, CANONICAL));
        rear = Math.min(rear, minAlpha(pixels, width, NAPE, CANONICAL));
        maxLandmarkError = Math.max(maxLandmarkError, landmarkError(pose, nightbladeSprite('head', pose, CANONICAL)));
      }
    }
    expect(HEADS).toHaveLength(6);
    expect(core).toBe(255);
    expect(rear).toBeGreaterThanOrEqual(250);
    expect(maxLandmarkError).toBeLessThanOrEqual(1);
    const pixels = rgba(rest);
    expect(minAlpha(pixels, width, NECK_CORE, CANONICAL)).toBe(255);
    expect(minAlpha(pixels, width, NAPE, CANONICAL)).toBeGreaterThanOrEqual(250);
    // Two different old failure modes: an exposed back edge or a head buried to hide it.
    const gapped = renderAtlas(atlas, width, height, (['head', 'wrap'] as const).map(layer =>
      nightbladeSprite(layer, REST, CANONICAL)));
    expect(minAlpha(gapped, width, NAPE, CANONICAL)).toBeLessThan(250);
    const head = nightbladeSprite('head', REST, CANONICAL);
    expect(landmarkError(REST, { ...head, y: head.y + 6 * art.pixelRatio })).toBeGreaterThan(1);
  } finally { rest.dispose(); atlas.dispose(); }
});

test.each([[300, 240], [350, 480], [260, 100], [900, 600]])('actual painted poses fit a %s × %s stage and keep both boots still', (width, height) => {
  const layout = nightbladeLayout(width, height);
  const expectedScale = Math.min(width / art.stage.width, Math.min(height - 4, width * 1.65) / art.stage.height);
  expect(layout.scale).toBeCloseTo(expectedScale);
  expect(layout.left).toBeCloseTo((width - art.stage.width * expectedScale) / 2);
  expect(layout.top).toBeCloseTo(height - art.stage.height * expectedScale);
  // Render a guard band, so offstage pixels cannot get clipped and go undetected.
  const guard = 8, stride = width + guard * 2, rows = height + guard * 2;
  const projection = { ...layout, left: layout.left + guard, top: layout.top + guard };
  const atlas = decode('atlas');
  try {
    const baseline = renderAtlas(atlas, stride, rows, frames(REST, projection));
    const shinRow = Math.ceil(projection.top + 350 * layout.scale);
    const feet = baseline.slice(shinRow * stride * 4);
    expect(feet.some((value, i) => i % 4 === 3 && value > 200)).toBe(true);
    for (const t of [150, 430, 770, 1065, 1150, 1500, 1980]) {
      const pose = nightbladePose('signature', t);
      const pixels = renderAtlas(atlas, stride, rows, frames(pose, projection));
      expect(minAlpha(pixels, stride, NECK_CORE, projection)).toBe(255);
      expect(minAlpha(pixels, stride, NAPE, projection)).toBeGreaterThanOrEqual(250);
      expect(pixels.slice(shinRow * stride * 4)).toEqual(feet);
      let outside = 0;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < stride; x++) {
          if ((y < guard || y >= height + guard || x < guard || x >= width + guard) && pixels[(y * stride + x) * 4 + 3] > 0) outside++;
        }
      }
      expect(outside).toBe(0);
    }
  } finally { atlas.dispose(); }
});

test('both wrists remain covered even with the torso and bracer shell hidden', () => {
  const atlas = decode('atlas');
  const width = art.stage.width * art.pixelRatio, height = art.stage.height * art.pixelRatio;
  try {
    for (const t of [0, 430, 770, 1065, 1150, 1500, 1980]) {
      const pose = nightbladePose('signature', t);
      for (const [arm, hand] of [['bracerArm', 'bracerHand'], ['checkingArm', 'checkingHand']] as const) {
        const { x, y } = nightbladeLayer(hand, pose).origin;
        const sprites = [nightbladeSprite(arm, pose, CANONICAL), nightbladeSprite(hand, pose, CANONICAL)];
        const pixels = renderAtlas(atlas, width, height, sprites);
        expect(minAlpha(pixels, width, { left: x - 1, right: x + 1, top: y - 1, bottom: y + 1 }, CANONICAL))
          .toBeGreaterThanOrEqual(250);
      }
    }
  } finally { atlas.dispose(); }
});

test('both real contact pixels are opaque and the thumb stays on the same housing point through the held beat', () => {
  const atlas = decode('atlas');
  try {
    const pixels = rgba(atlas);
    for (const [id, marker] of [['shell', art.joints.bracerContact], ['checkingHand-contact', art.joints.thumbPad]] as const) {
      const { rect, position } = art.parts[id];
      const x = rect.x + (marker.x - position.x) * art.pixelRatio, y = rect.y + (marker.y - position.y) * art.pixelRatio;
      expect(pixels[(y * art.width + x) * 4 + 3]).toBe(255);
    }
  } finally { atlas.dispose(); }
  const gap = (time: number) => {
    const { housing, thumb } = nightbladeContact(nightbladePose('signature', time));
    return Math.hypot(housing.x - thumb.x, housing.y - thumb.y);
  };
  let worst = 0;
  for (let t = NIGHTBLADE_CONTACT.start; t <= NIGHTBLADE_CONTACT.end; t += 1) worst = Math.max(worst, gap(t));
  expect(worst).toBeLessThanOrEqual(NIGHTBLADE_CONTACT.tolerance);
  expect(gap(430)).toBeGreaterThan(15);
  expect(gap(1150)).toBeGreaterThan(15);
});

test('authored clips use real attachment swaps, settle deterministically, and preserve the fixed wrap and planted base', () => {
  const clips = Object.keys(NIGHTBLADE_DURATIONS) as NightbladeClip[];
  for (const clip of clips) {
    for (const t of clipSamples(clip)) {
      const pose = nightbladePose(clip, t);
      for (const layer of NIGHTBLADE_LAYERS) {
        const { x, y, angle, scale } = nightbladeSprite(layer, pose);
        expect(Number.isFinite(x + y + angle + scale)).toBe(true);
      }
      expect(nightbladeSprite('base', pose)).toEqual(nightbladeSprite('base', REST));
      expect(nightbladeSprite('wrap', pose)).toEqual(nightbladeSprite('wrap', REST));
    }
    if (clip !== 'focus' && clip !== 'ready') expect(nightbladePose(clip, NIGHTBLADE_DURATIONS[clip])).toEqual(REST);
  }
  expect(nightbladePose('idle', 1950).head).toBe('head-blink');
  expect(nightbladePose('signature', 430)).toMatchObject({ head: 'head-down', far: 'checkingHand-approach', tail: 'tail-drag' });
  expect(nightbladePose('signature', 770)).toMatchObject({ near: 'bracerHand-present', far: 'checkingHand-contact' });
  expect(nightbladePose('ready', 630)).toMatchObject({ head: 'head-ready', near: 'bracerHand-ready', far: 'checkingHand-ready' });
});

test('hold/release matches the authored pose, early release recovers from the exact exit, and repeated input cannot replay active beats', () => {
  expect(nightbladeInput('idle', 0, 'hold')?.clip).toBe('focus');
  const release = nightbladeInput('focus', 430, 'release');
  expect(release).toMatchObject({ clip: 'signature', offset: 430 });
  expect(nightbladePose('focus', 430)).toEqual(nightbladePose('signature', 430));
  for (const [at, input] of [[140, 'release'], [300, 'cancel'], [430, 'cancel']] as const) {
    const exit = nightbladeInput('focus', at, input);
    expect(exit).toMatchObject({ clip: 'recover', from: at, offset: 0 });
    expect(nightbladePose('recover', 0, at)).toEqual(nightbladePose('focus', at));
    for (const t of clipSamples('recover')) {
      expect(nightbladePose('recover', t, at)).not.toMatchObject({ far: 'checkingHand-contact' });
      expect(nightbladePose('recover', t, at).glint).toBe(0);
    }
    expect(nightbladePose('recover', 440, at)).toEqual(REST);
  }
  expect(nightbladeInput('signature', 910, 'tap')).toBeNull();
  expect(nightbladeInput('ready', 630, 'body')).toBeNull();
  expect(nightbladeInput('signature', 910, 'park')).toMatchObject({ clip: 'idle', offset: 0, play: false });
  expect(nightbladeInput('signature', NIGHTBLADE_DURATIONS.signature, 'body')?.clip).toBe('acknowledge');
});
