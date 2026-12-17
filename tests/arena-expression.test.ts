import { describe, expect, test } from '@jest/globals';

import type { Expression } from '../src/components/world/arena-expression';
import { HOME_RIG_FIGHTERS, homeRigDuration, homeRigPose, type HomeRigClip } from '../src/components/world/home-rig';
import { NIGHTBLADE_DURATIONS, nightbladePose } from '../src/components/world/nightblade-performance';
import { SAGE_DURATION, sagePose } from '../src/components/world/sage-performance';
import { SHOWCASE_IDLE_MS } from '../src/components/world/showcase';

type Rig = {
  name: string;
  duration: (clip: HomeRigClip) => number;
  sample: (clip: HomeRigClip, time: number, from?: number) => { expression: Expression };
};

const rigs: Rig[] = [
  { name: 'Sage', duration: clip => SAGE_DURATION[clip], sample: sagePose },
  { name: 'Nightblade', duration: clip => NIGHTBLADE_DURATIONS[clip], sample: nightbladePose },
  ...HOME_RIG_FIGHTERS.map((id): Rig => ({
    name: id, duration: clip => homeRigDuration(id, clip),
    sample: (clip, t, from) => homeRigPose(id, clip, t, from),
  })),
];

describe.each(rigs)('$name Arena portrait', ({ duration, sample }) => {
  test('idle breath and signature meet at rest and include a gradual blink', () => {
    const rest = sample('idle', 0);
    expect(duration('idle')).toBe(SHOWCASE_IDLE_MS);
    expect(sample('idle', SHOWCASE_IDLE_MS)).toEqual(rest);
    expect(sample('signature', 0).expression).toEqual(rest.expression);
    expect(sample('signature', duration('signature')).expression).toEqual(rest.expression);
    const lids = Array.from({ length: 175 }, (_, i) => sample('idle', i * 16).expression.blink);
    expect(Math.max(...lids)).toBe(1);
    expect(lids.filter(n => n > 0 && n < 1).length).toBeGreaterThan(8);
  });

  test('a cancelled hold starts at the current expression, even halfway through a nod', () => {
    for (const t of [160, 290, duration('focus')]) {
      const held = sample('focus', t).expression;
      expect(sample('recover', 0, t).expression).toEqual(held);
      expect(sample('signature', t).expression).toEqual(held);
    }
  });

  test('facial controls ease through each cue without a one-frame cut', () => {
    const max = { blink: 0, focus: 0, gaze: 0, nod: 0 };
    for (const clip of ['arrival', 'idle', 'signature', 'acknowledge', 'ready', 'recover'] as const) {
      let prev = sample(clip, 0).expression;
      for (let t = 16; t <= duration(clip) + 15; t += 16) {
        const next = sample(clip, Math.min(t, duration(clip))).expression;
        for (const k of Object.keys(max) as (keyof Expression)[]) {
          max[k] = Math.max(max[k], Math.abs(next[k] - prev[k]));
        }
        prev = next;
      }
    }
    expect(max.blink).toBeLessThan(.34);
    expect(max.focus).toBeLessThan(.14);
    expect(max.gaze).toBeLessThan(.24);
    expect(max.nod).toBeLessThan(.15);
  });
});
