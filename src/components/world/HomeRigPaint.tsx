import {
  Atlas, BlurMask, Circle, FilterMode, Group, MipmapMode, Oval, Picture, RoundedRect, Skia, createPicture, type SkData, type SkImage,
} from '@shopify/react-native-skia';
import { Platform } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { drawHomeRigAttack, type View } from './attack-fx';
import {
  HOME_RIG_ART, HOME_RIG_SPECS, apply, homeRigBody, homeRigLayout, homeRigSprites, homeRigTransforms,
  type HomeRigFighter, type HomeRigPose,
} from './home-rig';

export const HOME_RIG_SOURCES: Record<HomeRigFighter, { atlas: number; rest: number }> = {
  sylva: { atlas: require('../../../assets/images/fighters/home/sylva/atlas.png'), rest: require('../../../assets/images/fighters/home/sylva/rest.png') },
  titan: { atlas: require('../../../assets/images/fighters/home/titan/atlas.png'), rest: require('../../../assets/images/fighters/home/titan/rest.png') },
  ember: { atlas: require('../../../assets/images/fighters/home/ember/atlas.png'), rest: require('../../../assets/images/fighters/home/ember/rest.png') },
  frost: { atlas: require('../../../assets/images/fighters/home/frost/atlas.png'), rest: require('../../../assets/images/fighters/home/frost/rest.png') },
};
const sampling = { filter: FilterMode.Linear, mipmap: MipmapMode.None };

export function decodeHomeRigAtlas(fighter: HomeRigFighter) {
  return (data: SkData) => {
    try {
      const image = Skia.Image.MakeImageFromEncoded(data);
      if (!image) throw new Error(`${fighter} atlas could not be decoded.`);
      const art = HOME_RIG_ART[fighter];
      if (image.width() !== art.width || image.height() !== art.height) {
        image.dispose();
        throw new Error(`${fighter} atlas dimensions do not match the rig.`);
      }
      return image;
    } finally {
      data.dispose();
    }
  };
}

export function releaseHomeRigAtlas(image: SkImage) {
  if (Platform.OS === 'web') {
    // Web recordings retain the JS image handle. Release it after the child Canvas queues teardown.
    queueMicrotask(() => scheduleOnUI(() => {
      'worklet';
      image.dispose();
    }));
  } else image.dispose();
}

type PoseValue = SharedValue<HomeRigPose>;

/** Light that belongs to the prop: drawn in rest stage coordinates inside the prop's own transform. */
function PropLight({ fighter, pose }: { fighter: HomeRigFighter; pose: PoseValue }) {
  const { fx } = HOME_RIG_SPECS[fighter];
  const transform = useDerivedValue(() => {
    const t = homeRigTransforms(fighter, pose.get()).prop;
    return [{ translateX: t.x }, { translateY: t.y }, { rotate: Math.atan2(t.b, t.a) }, { scale: Math.hypot(t.a, t.b) }];
  });
  const outer = useDerivedValue(() => Math.min(1, pose.get().glow) * .42);
  const inner = useDerivedValue(() => Math.min(1, Math.max(0, pose.get().glow - .3)) * .55);
  return <Group transform={transform} blendMode="screen">
    {fx.glows.map((g, i) => 'r' in g ? <Group key={i}>
      <Circle cx={g.x} cy={g.y} r={g.r} color={fx.color} opacity={outer}><BlurMask blur={g.r * .55} style="normal" /></Circle>
      <Circle cx={g.x} cy={g.y} r={g.r * .35} color={fx.core} opacity={inner}><BlurMask blur={g.r * .3} style="normal" /></Circle>
    </Group> : <Group key={i}>
      <RoundedRect x={g.x - 3} y={g.y - 3} width={g.w + 6} height={g.h + 6} r={4} color={fx.color} opacity={outer}>
        <BlurMask blur={5} style="normal" />
      </RoundedRect>
      <RoundedRect x={g.x} y={g.y} width={g.w} height={g.h} r={2} color={fx.core} opacity={inner}>
        <BlurMask blur={2} style="normal" />
      </RoundedRect>
    </Group>)}
  </Group>;
}

/** The signature's one burst: a scan or sweep ring, a ground ripple, or sparks off the caught pulse. */
function Burst({ fighter, pose }: { fighter: HomeRigFighter; pose: PoseValue }) {
  const { fx: { burst, color, core } } = HOME_RIG_SPECS[fighter];
  const frame = useDerivedValue(() => {
    const p = pose.get().burst;
    const centre = burst.attach === 'prop' ? apply(homeRigTransforms(fighter, pose.get()).prop, burst) : burst;
    const ease = 1 - (1 - p) * (1 - p);
    return { x: centre.x, y: centre.y, r: burst.from + (burst.to - burst.from) * ease, opacity: p > 0 && p < 1 ? (1 - p) * .9 : 0 };
  });
  const ringX = useDerivedValue(() => frame.get().x - frame.get().r);
  const ringY = useDerivedValue(() => frame.get().y - frame.get().r * burst.squash);
  const ringW = useDerivedValue(() => frame.get().r * 2);
  const ringH = useDerivedValue(() => frame.get().r * 2 * burst.squash);
  const opacity = useDerivedValue(() => frame.get().opacity);
  if (burst.kind === 'spark') {
    return <Group blendMode="screen" opacity={opacity}>
      {[0, 1, 2, 3, 4, 5].map(i => <Spark key={i} frame={frame} angle={i * Math.PI / 3 + .3} color={i % 2 ? color : core} />)}
    </Group>;
  }
  return <Group blendMode="screen" opacity={opacity}>
    <Oval x={ringX} y={ringY} width={ringW} height={ringH} color={color} style="stroke" strokeWidth={1.6}>
      <BlurMask blur={1.2} style="normal" />
    </Oval>
  </Group>;
}

function Spark({ frame, angle, color }: {
  frame: SharedValue<{ x: number; y: number; r: number; opacity: number }>; angle: number; color: string;
}) {
  const cx = useDerivedValue(() => frame.get().x + Math.cos(angle) * frame.get().r);
  const cy = useDerivedValue(() => frame.get().y + Math.sin(angle) * frame.get().r);
  return <Circle cx={cx} cy={cy} r={1.8} color={color}><BlurMask blur={1.5} style="normal" /></Circle>;
}

/** The attack (bolts, rubble, fireballs, ice), drawn in stage space from the attack clock. */
function Attack({ fighter, pose, view }: { fighter: HomeRigFighter; pose: PoseValue; view: View }) {
  const { stage: { width, height } } = HOME_RIG_ART[fighter];
  const picture = useDerivedValue(() => createPicture(canvas => drawHomeRigAttack(canvas, fighter, pose.get(), view),
    Skia.XYWHRect(-width * 2, -height, width * 5, height * 2.5)));
  return <Picture picture={picture} />;
}

/** Shared by the game and Motion Workbench: one atlas draw for every painted part, then light. */
export function HomeRigPaint({ fighter, width, height, image, pose, effects = true }: {
  fighter: HomeRigFighter; width: number; height: number; image: SkImage; pose: PoseValue; effects?: boolean;
}) {
  const { stage } = HOME_RIG_ART[fighter];
  const layout = homeRigLayout(fighter, width, height);
  const grounded = HOME_RIG_SPECS[fighter].fx.burst.attach === 'stage';
  const frame = useDerivedValue(() => homeRigSprites(fighter, pose.get()));
  const sprites = useDerivedValue(() => frame.get().map(sprite => sprite.rect));
  const transforms = useDerivedValue(() => frame.get().map(({ a, b, x, y }) => Skia.RSXform(a, b, x, y)));
  // Lean, hop and squash move the whole painting about the feet, so no joint ever opens.
  const body = useDerivedValue(() => homeRigBody(fighter, pose.get()).transform);
  // The contact shadow tightens and fades while the feet leave the floor.
  const shadow = useDerivedValue(() => .67 * Math.max(.3, 1 + pose.get().lift / 30));
  return <Group transform={[{ translateX: layout.left }, { translateY: layout.top }, { scale: layout.scale }]}>
    <Oval x={stage.width * .2} y={stage.height - 7} width={stage.width * .6} height={5} color="#050811" opacity={shadow}>
      <BlurMask blur={3} style="normal" />
    </Oval>
    {effects && grounded ? <Burst fighter={fighter} pose={pose} /> : null}
    <Group origin={{ x: stage.width / 2, y: stage.height }} transform={body}>
      <Atlas image={image} sprites={sprites} transforms={transforms} sampling={sampling} />
      {effects ? <>
        <PropLight fighter={fighter} pose={pose} />
        {grounded ? null : <Burst fighter={fighter} pose={pose} />}
      </> : null}
    </Group>
    {effects ? <Attack fighter={fighter} pose={pose} view={{
      left: -layout.left / layout.scale, right: (width - layout.left) / layout.scale, top: -layout.top / layout.scale,
    }} /> : null}
  </Group>;
}
