import {
  Atlas, BlurMask, Circle, FilterMode, Group, Line, MipmapMode, Skia, type SkImage, vec,
} from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { SAGE_PAINT_ORDER, sagePose, sageSprite } from './sage-performance';

export const sageAtlasSource = require('../../../assets/images/fighters/home/sage-atlas.png');
export const sageRestSource = require('../../../assets/images/fighters/home/sage-rest.png');
export type SageLayer = (typeof SAGE_PAINT_ORDER)[number];
type SagePoseValue = SharedValue<ReturnType<typeof sagePose>>;
const sampling = { filter: FilterMode.Linear, mipmap: MipmapMode.None };

/** The selected painted parts in paint order, as one atlas draw: no per-layer clip or save layer. */
function PaintedRig({ image, pose, order }: { image: SkImage; pose: SagePoseValue; order: readonly SageLayer[] }) {
  const sprites = useDerivedValue(() => order.map(layer => sageSprite(layer, pose.get()).rect));
  const transforms = useDerivedValue(() => order.map(layer => {
    const sprite = sageSprite(layer, pose.get());
    return Skia.RSXform(sprite.scos, sprite.ssin, sprite.tx, sprite.ty);
  }));
  return <Atlas image={image} sprites={sprites} transforms={transforms} sampling={sampling} />;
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

/** Shared by the game and Motion Workbench. `effects` mounts the constellation; leave it off when unused. */
export function SagePaint({ image, pose, layers = SAGE_PAINT_ORDER, effects = true }: {
  image: SkImage; pose: SagePoseValue; layers?: readonly SageLayer[]; effects?: boolean;
}) {
  const order = SAGE_PAINT_ORDER.filter(layer => layers.includes(layer));
  return <Group>
    {order.length ? <PaintedRig key={order.join()} image={image} pose={pose} order={order} /> : null}
    {effects && layers.includes('star') ? <Constellation pose={pose} /> : null}
  </Group>;
}
