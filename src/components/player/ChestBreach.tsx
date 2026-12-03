import {
  BlurMask, Canvas, ColorMatrix, FilterMode, Group, Image as PaintedImage, Oval, Paint,
  Rect, Shader, ImageShader, Skia, useImage, type DataSourceParam, type SkImage, type SkRuntimeEffect,
} from '@shopify/react-native-skia';
import { useLayoutEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { CHESTS, type ChestFamily } from '../../assets/chests';
import { containmentSeams, containmentVapor } from '../../assets/containment';
import { breachFrame, breachLayout, CHEST_BREACH, containmentFlow, CONTAINMENT_VAPOR_SHADER, vaporProjection, VAPOR_FLOW } from './chest-breach';

export type CinematicReward = { source: DataSourceParam; width: number; height: number; power: boolean; duplicate: boolean };

let vaporMaterial: SkRuntimeEffect | null = null;
function material() {
  if (!vaporMaterial) vaporMaterial = Skia.RuntimeEffect.Make(CONTAINMENT_VAPOR_SHADER);
  if (!vaporMaterial) throw new Error('Unable to compile the containment vapor material.');
  return vaporMaterial;
}

function Vapor({ image, frame, projection, near }: {
  image: SkImage; frame: Readonly<SharedValue<ReturnType<typeof containmentFlow>>>;
  projection: Readonly<SharedValue<ReturnType<typeof vaporProjection>>>; near: boolean;
}) {
  const opacity = useDerivedValue(() => frame.get().opacity);
  const transform = useDerivedValue(() => {
    const p = projection.get();
    return [{ translateX: p.left }, { translateY: p.top },
      { scaleX: p.span / VAPOR_FLOW.width }, { scaleY: p.rise / VAPOR_FLOW.height }];
  });
  const uniforms = useDerivedValue(() => {
    const { lower, upper, mix } = frame.get();
    return { cell: [VAPOR_FLOW.width, VAPOR_FLOW.height], columns: VAPOR_FLOW.columns,
      lower, upper, blend: mix, nearLayer: near ? 1 : 0 };
  });
  return <Group opacity={opacity} transform={transform}>
    <Rect x={0} y={0} width={VAPOR_FLOW.width} height={VAPOR_FLOW.height}>
      <Shader source={material()} uniforms={uniforms}>
        <ImageShader image={image} tx="clamp" ty="clamp" sampling={{ filter: FilterMode.Linear }} />
      </Shader>
    </Rect>
  </Group>;
}

function RewardLight({ image, reward, width, height, progress }: {
  image: SkImage; reward: CinematicReward; width: number; height: number; progress: SharedValue<number>;
}) {
  const opacity = useDerivedValue(() => breachFrame(progress.get()).reward);
  const light = useDerivedValue(() => breachFrame(progress.get()).rewardLight * .65);
  const matrix = useDerivedValue(() => {
    const color = breachFrame(progress.get()).reward;
    if (reward.power && !reward.duplicate) return [
      color * .769, 0, 0, 0, 0, 0, color, 0, 0, 0, 0, 0, color * .224, 0, 0, 0, 0, 0, 1, 0,
    ];
    return [color, 0, 0, 0, 0, 0, color, 0, 0, 0, 0, 0, color, 0, 0, 0, 0, 0, reward.duplicate ? .24 : 1, 0];
  });
  const rect = reward.power
    ? { x: width * .37, y: height * .37, width: width * .26, height: width * .26 }
    : { x: width * .1428, y: height * .2125, width: width * .7144, height: height * .5625 };
  return <Group opacity={opacity}>
    <Group opacity={light} layer={<Paint><ColorMatrix matrix={[
      0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0,
    ]} /><BlurMask blur={5} style="normal" /></Paint>}>
      <PaintedImage image={image} {...rect} fit="contain" />
    </Group>
    <Group layer={<Paint><ColorMatrix matrix={matrix} /></Paint>}>
      <PaintedImage image={image} {...rect} fit="contain" />
    </Group>
  </Group>;
}

export function ChestBreach({ family, width, height, active, progress, onReady, onError, fullStage = false, reward }: {
  family: ChestFamily; width: number; height: number; active: boolean; progress: SharedValue<number>;
  onReady: () => void; onError: (error: Error) => void; fullStage?: boolean; reward?: CinematicReward;
}) {
  const chest = CHESTS[family], geometry = CHEST_BREACH[family];
  const closed = useImage(chest.closed, onError), opened = useImage(chest.open, onError);
  const vapor = useImage(containmentVapor, onError), seam = useImage(containmentSeams[family], onError);
  const item = useImage(reward?.source ?? null, onError);
  useLayoutEffect(() => { if (closed && opened && vapor && seam && (!reward || item)) onReady(); },
    [closed, opened, vapor, seam, reward, item, onReady]);
  const fit = breachLayout(width, height, geometry, fullStage);
  const grade = useDerivedValue(() => fullStage ? breachFrame(progress.get()).grade : 0);
  const chestOpacity = useDerivedValue(() => reward ? breachFrame(progress.get()).chest : 1);
  const closedOpacity = useDerivedValue(() => breachFrame(progress.get()).opened ? 0 : 1);
  const openOpacity = useDerivedValue(() => breachFrame(progress.get()).opened ? 1 : 0);
  const seamOpacity = useDerivedValue(() => breachFrame(progress.get()).seam);
  const shellMatrix = useDerivedValue(() => {
    const shade = breachFrame(progress.get()).shell;
    return [shade, 0, 0, 0, 0, 0, shade, 0, 0, 0, 0, 0, shade, 0, 0, 0, 0, 0, 1, 0];
  });
  const flow = useDerivedValue(() => containmentFlow(progress.get()));
  const projection = useDerivedValue(() => vaporProjection(progress.get(), width, height, geometry, fullStage));
  const transform = useDerivedValue(() => {
    const f = breachFrame(progress.get());
    return [{ translateX: width / 2 }, { translateY: fit.floor + f.impulse },
      { scale: f.push }, { translateX: -geometry.width * fit.scale / 2 },
      { translateY: -geometry.height * fit.scale }, { scale: fit.scale }];
  });
  if (!active || !closed || !opened || !vapor || !seam || (reward && !item) || width <= 0 || height <= 0) return null;
  return <View testID="chest-breach-canvas" pointerEvents="none" style={StyleSheet.absoluteFill}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Canvas style={{ width, height }} accessible={false}>
      <Rect x={0} y={0} width={width} height={height} color="#03070C" opacity={grade} />
      <Vapor image={vapor} frame={flow} projection={projection} near={false} />
      <Group opacity={chestOpacity} transform={transform}>
        <Oval x={40} y={geometry.height - 14} width={535} height={18} color="#000000" opacity={.7}>
          <BlurMask blur={8} style="normal" />
        </Oval>
        <Group opacity={closedOpacity}>
          <Group layer={<Paint><ColorMatrix matrix={shellMatrix} /></Paint>}>
            <PaintedImage image={closed} x={0} y={geometry.height - geometry.closedHeight}
              width={geometry.width} height={geometry.closedHeight} fit="fill" />
          </Group>
          <PaintedImage image={seam} x={0} y={geometry.height - geometry.closedHeight}
            width={geometry.width} height={geometry.closedHeight} fit="fill" opacity={seamOpacity} />
        </Group>
        <Group opacity={openOpacity}>
          <PaintedImage image={opened} x={0} y={0} width={geometry.width} height={geometry.height} fit="fill" />
        </Group>
      </Group>
      {item && reward && fullStage ? <RewardLight image={item} reward={reward} width={width} height={height} progress={progress} /> : null}
      <Vapor image={vapor} frame={flow} projection={projection} near />
      <Group transform={transform} opacity={openOpacity}>
        <Group opacity={chestOpacity} clip={{ x: 0, y: geometry.frontY, width: geometry.width, height: geometry.height - geometry.frontY }}>
          <PaintedImage image={opened} x={0} y={0} width={geometry.width} height={geometry.height} fit="fill" />
        </Group>
      </Group>
    </Canvas>
  </View>;
}
