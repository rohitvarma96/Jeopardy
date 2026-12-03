export const DOCK_ARC_MS = 340;

export type DockArc = { from: number; to: number; source: number; charge: number };

function ease(progress: number, start: number, end: number) {
  'worklet';
  const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function dockArcFrame(arc: DockArc, progress: number) {
  'worklet';
  const { from, to, source, charge } = arc;
  const direction = to === from ? to >= source ? 1 : -1 : to > from ? 1 : -1;
  const travel = ease(progress, .015, .70);
  return {
    direction,
    position: from + (to - from) * travel,
    signal: ease(progress, 0, .13) * (1 - ease(progress, .68, .87)),
    send: charge * (1 - ease(progress, .02, .38)),
    receive: ease(progress, .52, .94),
    flare: ease(progress, .53, .68) * (1 - ease(progress, .75, .99)),
  };
}
