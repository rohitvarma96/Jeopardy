import { FilterMode, Group, ImageShader, MipmapMode, Path, Shader, Skia, Vertices, type SkImage, type SkRuntimeEffect } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { useDerivedValue, type DerivedValue, type SharedValue } from 'react-native-reanimated';

import fragments from '../../assets/brawler-fragments.json';
import type { FighterId } from '../../game/types/fighter';
import { KO_STYLE, koFragment, koFrame, SIGNAL_DISSOLVE_SHADER } from '../battle/signature-motion';
import { COMBAT_ROSTER } from './combat/roster';
import type { PaintedMesh } from './combat/painted-mesh';

/** A knockout: when it lands on the clock, and the winner, whose element it takes. */
export type DefeatPaint = { atMs: number; elapsed: SharedValue<number>; motionEnabled: boolean; by?: FighterId };
type Point = { x: number; y: number };
type Props = {
  fighterId: FighterId; image: SkImage; width: number; height: number;
  mesh: PaintedMesh; vertices: DerivedValue<Point[]>; defeat: DefeatPaint;
};
let material: SkRuntimeEffect | null = null;
function signalMaterial() {
  if (!material) {
    material = Skia.RuntimeEffect.Make(SIGNAL_DISSOLVE_SHADER);
    if (!material) throw new Error('Unable to compile the painted Brawler vaporization shader.');
  }
  return material;
}

/**
 * Each element's knockout look: the burning rim, the wash over what is left, and the fragments'
 * shape and colours (the second colour every third fragment).
 */
export const ELEMENT_KO: Record<FighterId, { rim: string; tint: string; shape: string; colors: readonly [string, string] }> = {
  frost: { rim: '#BDF4FF', tint: '#9FE6FF', shape: 'M0 -7L2.4 0L0 8L-2.4 0Z', colors: ['#E6FBFF', '#7FE3FF'] },
  ember: { rim: '#FFB13B', tint: '#2A0E05', shape: 'M0 -2.8L2.8 0L0 2.8L-2.8 0Z', colors: ['#FFB13B', '#FF4A1A'] },
  arcane: { rim: '#E4D8FF', tint: '#A78CFF', shape: 'M0 -5L1.2 -1.2L5 0L1.2 1.2L0 5L-1.2 1.2L-5 0L-1.2 -1.2Z', colors: ['#F6F0FF', '#A78CFF'] },
  shadow: { rim: '#FF2A4A', tint: '#0B0610', shape: 'M-4 -1Q0 -5 4 -1Q0 3 -4 -1Z', colors: ['#1A0B14', '#FF2A4A'] },
  sylva: { rim: '#9BF06B', tint: '#3E9E3A', shape: 'M0 -5.5Q4.2 0 0 5.5Q-4.2 0 0 -5.5Z', colors: ['#9BF06B', '#3E9E3A'] },
  titan: { rim: '#FFE08A', tint: '#FFC860', shape: 'M0 -3.2L3.2 0L0 3.2L-3.2 0Z', colors: ['#FFF2C4', '#FFC860'] },
};
const CHIP = 'M-2 -4L3 -1L1 4L-3 2Z';

function Fragment({ index, anchor, vertices, defeat, accent }: {
  index: number; anchor: { vertex: number; color: string }; vertices: DerivedValue<Point[]>; defeat: DefeatPaint; accent: string;
}) {
  const by = defeat.by ?? null;
  const frame = useDerivedValue(() => koFragment(defeat.elapsed.get() - defeat.atMs, index, by));
  const opacity = useDerivedValue(() => frame.get().opacity);
  const transform = useDerivedValue(() => {
    const point = vertices.get()[anchor.vertex], motion = frame.get();
    return [{ translateX: point.x + motion.x }, { translateY: point.y + motion.y },
      { rotate: motion.rotation }, { scaleX: motion.scale }, { scaleY: motion.scale * motion.stretch }];
  });
  if (!by) return <Group opacity={opacity} transform={transform}>
    <Path path={CHIP} color={anchor.color} />
    {index % 3 === 0 ? <Path path={CHIP} color={accent} style="stroke" strokeWidth={.55} opacity={.75} /> : null}
  </Group>;
  const look = ELEMENT_KO[by];
  // Frost shards and shadow wisps keep some of the loser's paint; the rest are the element itself.
  const paint = (by === 'frost' || by === 'shadow') && index % 3 === 1;
  return <Group opacity={opacity} transform={transform}>
    <Path path={look.shape} color={paint ? anchor.color : look.colors[index % 3 === 0 ? 1 : 0]} />
    {by === 'frost' ? <Path path={look.shape} color={look.colors[0]} style="stroke" strokeWidth={.6} opacity={.8} /> : null}
  </Group>;
}

function VaporPaint({ fighterId, image, width, height, mesh, vertices, defeat }: Props) {
  const source = signalMaterial();
  const spec = fragments[fighterId], accent = COMBAT_ROSTER[fighterId].accent;
  if (spec.width !== width || spec.height !== height || spec.points.some(point => point.vertex >= mesh.bind.length)) {
    throw new Error('Painted vaporization anchors are stale. Rebuild Brawler fragments.');
  }
  const by = defeat.by ?? null;
  const look = by ? ELEMENT_KO[by] : null;
  const rim = useMemo(() => [...Skia.Color(look?.rim ?? accent)].slice(0, 3), [look, accent]);
  const tint = useMemo(() => [...Skia.Color(look?.tint ?? accent)].slice(0, 3), [look, accent]);
  const style = by ? KO_STYLE[by] : 0;
  const frame = useDerivedValue(() => koFrame(defeat.elapsed.get() - defeat.atMs, true, by));
  const opacity = useDerivedValue(() => frame.get().opacity);
  const lift = useDerivedValue(() => [{ translateY: frame.get().lift }]);
  const uniforms = useDerivedValue(() => ({
    dimensions: [width, height], progress: frame.get().progress, edge: frame.get().edge,
    accent: rim, seed: width + height * .37, style, wash: frame.get().wash, tint,
  }));
  return <Group>
    <Group opacity={opacity} transform={lift}>
      <Vertices vertices={vertices} textures={mesh.textures} indices={mesh.indices} mode="triangles">
        <Shader source={source} uniforms={uniforms}>
          <ImageShader image={image} tx="decal" ty="decal" sampling={{ filter: FilterMode.Linear, mipmap: MipmapMode.None }} />
        </Shader>
      </Vertices>
    </Group>
    {spec.points.map((anchor, index) => <Fragment key={index} index={index} anchor={anchor}
      vertices={vertices} defeat={defeat} accent={accent} />)}
  </Group>;
}

export function PaintedVaporization(props: Props) {
  if (!props.defeat.motionEnabled || props.defeat.atMs < 0) return null;
  return <VaporPaint {...props} />;
}
