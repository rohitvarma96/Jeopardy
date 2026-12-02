import { actorPosition, type StageGeometry } from '../../src/components/battle/combatGeometry';
import { paintedMeshFor } from '../../src/components/fighters/combat/painted-assets';
import { paintedAnchor, type PaintedMesh } from '../../src/components/fighters/combat/painted-mesh';
import type { Side } from '../../src/game/battle';
import type { FighterId } from '../../src/game/types/fighter';

type Point = { x: number; y: number };

/** Three arenas: a short phone, the typical phone (366 x 250), and a large phone. */
export const ARENAS: StageGeometry[] = [
  { width: 336, height: 150 }, { width: 366, height: 250 }, { width: 420, height: 300 },
].map((size) => ({ ...size, fighterHeight: Math.min(size.height - 40, (size.width - 24) * .65) }));

/** A point in a side's rig space (feet at 260, 540) on screen, as the arena draws that side. */
export function toScreen(side: Side, geometry: StageGeometry, point: Point): Point {
  const position = actorPosition(side, geometry);
  return {
    x: position.x + position.direction * position.scale * (point.x - 260),
    y: position.ground + position.scale * (point.y - 540),
  };
}

/** The rival's chest on screen: its standing torso, 55% of the way from hip to neck. */
export function rivalChest(fighterId: FighterId, side: Side, geometry: StageGeometry): Point {
  const mesh = paintedMeshFor(fighterId);
  return toScreen(side, geometry, paintedAnchor(mesh, mesh.rest, 'torso', .55));
}

/**
 * Every visible triangle's distortion against its bind shape. `folded` counts triangles turned
 * inside-out; `stretch` is the worst factor any triangle is stretched or squeezed by along any
 * direction (1 is rigid).
 */
export function triangleDistortion(mesh: PaintedMesh, vertices: readonly Point[]) {
  let folded = 0, stretch = 1;
  for (let index = 0; index < mesh.indices.length; index += 3) {
    const [i, j, k] = [mesh.indices[index], mesh.indices[index + 1], mesh.indices[index + 2]];
    const b1 = { x: mesh.bind[j].x - mesh.bind[i].x, y: mesh.bind[j].y - mesh.bind[i].y };
    const b2 = { x: mesh.bind[k].x - mesh.bind[i].x, y: mesh.bind[k].y - mesh.bind[i].y };
    const d1 = { x: vertices[j].x - vertices[i].x, y: vertices[j].y - vertices[i].y };
    const d2 = { x: vertices[k].x - vertices[i].x, y: vertices[k].y - vertices[i].y };
    const bindArea = b1.x * b2.y - b1.y * b2.x;
    // J maps bind edges to deformed edges: J = D * B^-1.
    const inv = { a: b2.y / bindArea, b: -b2.x / bindArea, c: -b1.y / bindArea, d: b1.x / bindArea };
    const a = d1.x * inv.a + d2.x * inv.c, b = d1.x * inv.b + d2.x * inv.d;
    const c = d1.y * inv.a + d2.y * inv.c, d = d1.y * inv.b + d2.y * inv.d;
    const det = a * d - b * c;
    if (det <= 0) { folded++; continue; }
    const sum = a * a + b * b + c * c + d * d, root = Math.sqrt(Math.max(0, sum * sum - 4 * det * det));
    const high = Math.sqrt((sum + root) / 2), low = det / high;
    stretch = Math.max(stretch, high, 1 / low);
  }
  return { folded, stretch };
}

export { paintedMeshFor };
