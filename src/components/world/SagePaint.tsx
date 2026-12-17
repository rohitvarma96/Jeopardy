import {
  BlurMask, Circle, Group, Line, Picture, Skia, createPicture, type SkImage, vec,
} from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { PortraitAtlas } from './PortraitAtlas';
import { drawSageStrike, type View } from './attack-fx';
import { SAGE_PAINT_ORDER, SAGE_PARTS, sagePose, sageSprite } from './sage-performance';

export const sageAtlasSource = require('../../../assets/images/fighters/home/sage-atlas.png');
export const sageRestSource = require('../../../assets/images/fighters/home/sage-rest.png');
export type SageLayer = (typeof SAGE_PAINT_ORDER)[number];
type SagePoseValue = SharedValue<ReturnType<typeof sagePose>>;

function PaintedRig({ image, pose, order }: { image: SkImage; pose: SagePoseValue; order: readonly SageLayer[] }) {
  const frame = useDerivedValue(() => {
    const p = pose.get();
    const painted = { ...p, head: 'neutral' as const, headTurn: p.headTurn + .092 * p.expression.nod };
    return order.map(layer => {
      const { rect, scos, ssin, tx, ty } = sageSprite(layer, painted);
      return { rect, a: scos, b: ssin, x: tx, y: ty };
    });
  });
  return <PortraitAtlas fighter="arcane" image={image} frame={frame} pose={pose} index={order.indexOf('head')}
    count={order.length} neutral={SAGE_PARTS.neutral.rect} blink={SAGE_PARTS.blink.rect} />;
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

/** The constellation's stars shooting across into the opponent on Sage's right. */
function Strike({ strike, view }: { strike: SharedValue<number>; view: View }) {
  const picture = useDerivedValue(() => createPicture(canvas => drawSageStrike(canvas, strike.get(), view),
    Skia.XYWHRect(-1000, -1000, 4000, 3000)));
  return <Picture picture={picture} />;
}

/**
 * Shared by the game and Motion Workbench. `effects` mounts the constellation; leave it off when
 * unused. `strike` is ms into the signature (-1 outside it) and `view` the visible canvas in rig px.
 */
export function SagePaint({ image, pose, layers = SAGE_PAINT_ORDER, effects = true, strike, view }: {
  image: SkImage; pose: SagePoseValue; layers?: readonly SageLayer[]; effects?: boolean;
  strike?: SharedValue<number>; view?: View;
}) {
  const order = SAGE_PAINT_ORDER.filter(layer => layers.includes(layer));
  return <Group>
    {order.length ? <PaintedRig key={order.join()} image={image} pose={pose} order={order} /> : null}
    {effects && layers.includes('star') ? <Constellation pose={pose} /> : null}
    {effects && strike && view ? <Strike strike={strike} view={view} /> : null}
  </Group>;
}
