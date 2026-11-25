import { BlurMask, Circle, Group, Image as SkiaImage, Line, type SkImage, vec } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { SAGE_PAINT_ORDER, SAGE_PARTS, sageLayer, sagePose } from './sage-performance';

export const sageAtlasSource = require('../../../assets/images/fighters/home/sage-atlas.png');
export const sageRestSource = require('../../../assets/images/fighters/home/sage-rest.png');
export type SageLayer = (typeof SAGE_PAINT_ORDER)[number];
type SagePoseValue = SharedValue<ReturnType<typeof sagePose>>;

function PaintedLayer({ layer, image, pose }: { layer: SageLayer; image: SkImage; pose: SagePoseValue }) {
  const clip = useDerivedValue(() => SAGE_PARTS[sageLayer(layer, pose.get()).part].rect);
  const transform = useDerivedValue(() => {
    const frame = sageLayer(layer, pose.get()), part = SAGE_PARTS[frame.part];
    return [{ translateX: frame.x }, { translateY: frame.y }, { rotate: frame.rotation },
      { scale: frame.scale }, { translateX: -part.rect.x - part.anchor.x }, { translateY: -part.rect.y - part.anchor.y }];
  });
  return <Group transform={transform}><Group clip={clip}>
    <SkiaImage image={image} x={0} y={0} width={1536} height={1536} fit="fill" />
  </Group></Group>;
}

function Constellation({ pose }: { pose: SagePoseValue }) {
  const opacity = useDerivedValue(() => pose.get().constellation);
  const points = [[374, 168], [430, 121], [504, 155], [474, 211], [414, 202]] as const;
  return <Group opacity={opacity}>
    {points.map(([x, y], i) => <Group key={i}>
      <Line p1={vec(x, y)} p2={vec(...points[(i + 1) % points.length])} color="#C8B2FF" strokeWidth={1.6} />
      <Circle cx={x} cy={y} r={5} color="#A78CFF"><BlurMask blur={5} style="normal" /></Circle>
      <Circle cx={x} cy={y} r={2.2} color="#F6F0FF" />
    </Group>)}
  </Group>;
}

export function SagePaint({ image, pose, layers = SAGE_PAINT_ORDER, effects = true }: {
  image: SkImage; pose: SagePoseValue; layers?: readonly SageLayer[]; effects?: boolean;
}) {
  return <Group>
    {SAGE_PAINT_ORDER.filter(layer => layers.includes(layer)).map(layer =>
      <PaintedLayer key={layer} layer={layer} image={image} pose={pose} />)}
    {effects && layers.includes('star') ? <Constellation pose={pose} /> : null}
  </Group>;
}
