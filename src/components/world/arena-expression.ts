/** Continuous controls in head-local space. Positive gaze looks right, positive nod lowers the chin. */
export type Expression = { blink: number; focus: number; gaze: number; nod: number };
export const RELAXED: Expression = { blink: 0, focus: 0, gaze: 0, nod: 0 };

export function easeIn(t: number, start: number, end: number) {
  'worklet';
  const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return u * u * (3 - 2 * u);
}

export function pulse(t: number, start: number, peak: number, release: number, end: number) {
  'worklet';
  return easeIn(t, start, peak) * (1 - easeIn(t, release, end));
}

/** A fast close, brief contact and slower opening. The chin follows a little later. */
export function blinkAt(t: number, centre: number) {
  'worklet';
  return pulse(t, centre - 85, centre - 12, centre + 12, centre + 130);
}

export function relax(face: Expression, amount: number): Expression {
  'worklet';
  const p = 1 - amount;
  return { blink: face.blink * p, focus: face.focus * p, gaze: face.gaze * p, nod: face.nod * p };
}

/** Keep the timing of the painted rig's face cues, easing through the cuts on both sides. */
export function rigExpression(t: number, keys: readonly (readonly [number, string])[]): Expression {
  'worklet';
  let blink = 0, focus = 0, nod = 0;
  for (let i = 0; i < keys.length; i++) {
    const [at, value] = keys[i];
    const until = keys[i + 1]?.[0];
    if (value === 'blink' && until !== undefined) {
      const centre = (at + until) / 2;
      blink = blinkAt(t, centre);
      nod += .24 * pulse(t, centre - 110, centre + 70, centre + 85, centre + 340);
    } else if (value === 'narrow') {
      focus = easeIn(t, at - 90, at + 150) * (until === undefined ? 1 : 1 - easeIn(t, until - 140, until + 80));
      nod += .42 * easeIn(t, at, at + 340) * (until === undefined ? 1 : 1 - easeIn(t, until - 120, until + 165));
    }
  }
  return { blink, focus, gaze: .65 * focus, nod };
}
