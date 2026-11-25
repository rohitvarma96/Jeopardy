import {
  Blend, BlendMode, Circle, FractalNoise, Group, Image, RadialGradient, Rect, Skia, TileMode, vec, type SkImage,
} from '@shopify/react-native-skia';
import { memo, useMemo } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { atmosphereFrame, atmosphereMote, type AtmosphereKind } from './motion';

type Props = {
  width: number; height: number; time: SharedValue<number>; kind: AtmosphereKind; enabled: boolean;
};

/** Texture edge in pixels. The haze is soft and low-opacity, so this resolution is visually lossless. */
export const SMOKE_TEXTURE_SIZE = 384;

export function smokeSpec(floor: boolean) {
  return {
    freqX: floor ? .019 : .012, freqY: floor ? .028 : .017, octaves: 3, seed: floor ? 31 : 17,
    color: floor ? '#92AABB' : '#AAA1C2',
  };
}

/**
 * The haze's noise field never changes, only its transform. Rasterize it once per size on a CPU
 * surface instead of evaluating three octaves of fractal noise over a screen-sized area every
 * frame, which phones' GPUs struggle with. Same shader, same local coordinates, drawn once.
 */
export function rasterizeSmoke(radius: number, floor: boolean, size = SMOKE_TEXTURE_SIZE): SkImage | null {
  const surface = Skia.Surface.Make(size, size);
  if (!surface) return null;
  const spec = smokeSpec(floor);
  const canvas = surface.getCanvas();
  canvas.scale(size / (radius * 2), size / (radius * 2));
  canvas.translate(radius, radius);
  const paint = Skia.Paint();
  paint.setShader(Skia.Shader.MakeBlend(BlendMode.Modulate,
    Skia.Shader.MakeFractalNoise(spec.freqX, spec.freqY, spec.octaves, spec.seed, 0, 0),
    Skia.Shader.MakeRadialGradient(vec(0, 0), radius,
      [Skia.Color(spec.color), Skia.Color(`${spec.color}00`)], null, TileMode.Clamp)));
  canvas.drawRect(Skia.XYWHRect(-radius, -radius, radius * 2, radius * 2), paint);
  return surface.makeImageSnapshot();
}

function cachedSmoke(radius: number, floor: boolean) {
  try {
    return rasterizeSmoke(radius, floor);
  } catch {
    // No CPU surface here (e.g. a test VM where CanvasKit lives in another realm). The original
    // procedural drawing below is the visual reference, so fall back to it rather than lose the haze.
    return null;
  }
}

function Smoke({ width, height, time, kind, floor }: Omit<Props, 'enabled'> & { floor: boolean }) {
  const radius = width * .74;
  const texture = useMemo(() => cachedSmoke(radius, floor), [radius, floor]);
  const spec = smokeSpec(floor);
  const transform = useDerivedValue(() => {
    const frame = atmosphereFrame(time.get(), width, height, kind);
    return [
      { translateX: floor ? frame.floorX : frame.rearX },
      { translateY: floor ? frame.floorY : frame.rearY },
      { scaleY: height * (floor ? .12 : .28) / radius },
    ];
  });
  return <Group transform={transform} opacity={kind === 'battle' ? floor ? .16 : .13 : floor ? .23 : .2}>
    {texture ? <Image image={texture} x={-radius} y={-radius} width={radius * 2} height={radius * 2} fit="fill" />
      : <Rect x={-radius} y={-radius} width={radius * 2} height={radius * 2}>
        <Blend mode="modulate">
          <FractalNoise freqX={spec.freqX} freqY={spec.freqY} octaves={spec.octaves} seed={spec.seed} />
          <RadialGradient c={vec(0, 0)} r={radius} colors={[spec.color, `${spec.color}00`]} />
        </Blend>
      </Rect>}
  </Group>;
}

function Mote({ index, width, height, time }: { index: number; width: number; height: number; time: SharedValue<number> }) {
  const frame = useDerivedValue(() => atmosphereMote(time.get(), index, width, height));
  const x = useDerivedValue(() => frame.get().x);
  const y = useDerivedValue(() => frame.get().y);
  const opacity = useDerivedValue(() => frame.get().opacity);
  return <Circle cx={x} cy={y} r={index % 3 === 0 ? 1.1 : .65} color="#D8DEEF" opacity={opacity} />;
}

export const SceneAtmosphere = memo(function SceneAtmosphere({ width, height, time, kind, enabled }: Props) {
  const light = useDerivedValue(() => atmosphereFrame(time.get(), width, height, kind).light);
  if (!enabled) return null;
  return <Group clip={{ x: 0, y: 0, width, height }}>
    <Rect x={0} y={0} width={width} height={height} opacity={light}>
      <RadialGradient c={vec(width * .53, height * .32)} r={Math.max(width, height) * .6}
        colors={['#FF426E', '#FF426E00']} />
    </Rect>
    <Smoke width={width} height={height} time={time} kind={kind} floor={false} />
    <Smoke width={width} height={height} time={time} kind={kind} floor />
    {Array.from({ length: kind === 'arena' ? 8 : 6 }, (_, index) =>
      <Mote key={index} index={index} width={width} height={height} time={time} />)}
  </Group>;
});
