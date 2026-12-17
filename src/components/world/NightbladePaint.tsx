import {
  BlurMask, Circle, Group, Oval, Picture, Skia, createPicture, type SkData, type SkImage,
} from '@shopify/react-native-skia';
import { Platform } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { PortraitAtlas } from './PortraitAtlas';
import { drawNightbladeAttack } from './attack-fx';
import {
  NIGHTBLADE_ART, NIGHTBLADE_LAYERS, nightbladeContact, nightbladeLayout, nightbladePose, nightbladeSprite,
  type NightbladeLayer,
} from './nightblade-performance';

export const nightbladeAtlasSource = require('../../../assets/images/fighters/home/nightblade/atlas.png');
export const nightbladeRestSource = require('../../../assets/images/fighters/home/nightblade/rest.png');

export function decodeNightbladeAtlas(data: SkData) {
  try {
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) throw new Error('Nightblade atlas could not be decoded.');
    if (image.width() !== NIGHTBLADE_ART.width || image.height() !== NIGHTBLADE_ART.height) {
      image.dispose();
      throw new Error('Nightblade atlas dimensions do not match the rig.');
    }
    return image;
  } finally {
    data.dispose();
  }
}

export function releaseNightbladeAtlas(image: SkImage) {
  if (Platform.OS === 'web') {
    // Web recordings retain the JS image handle. Release it after the child Canvas queues teardown.
    queueMicrotask(() => scheduleOnUI(() => {
      'worklet';
      image.dispose();
    }));
  } else image.dispose();
}

export function NightbladePaint({ width, height, image, pose, effects = true, layers = NIGHTBLADE_LAYERS }: {
  width: number; height: number; image: SkImage; pose: SharedValue<ReturnType<typeof nightbladePose>>;
  effects?: boolean; layers?: readonly NightbladeLayer[];
}) {
  const layout = nightbladeLayout(width, height);
  const frame = useDerivedValue(() => {
    const p = pose.get();
    const painted = { ...p, head: 'head-neutral' as const, glance: p.glance + .032 * p.expression.nod };
    return layers.map(layer => {
      const { rect, scale, angle, x, y } = nightbladeSprite(layer, painted, layout);
      return { rect, a: scale * Math.cos(angle), b: scale * Math.sin(angle), x, y };
    });
  });
  const glint = useDerivedValue(() => pose.get().glint);
  const glintX = useDerivedValue(() => layout.left + nightbladeContact(pose.get()).housing.x * layout.scale);
  const glintY = useDerivedValue(() => layout.top + nightbladeContact(pose.get()).housing.y * layout.scale);
  const { stage } = NIGHTBLADE_ART;
  // Lean and squash move the whole painting about the feet, so no joint ever opens.
  const body = useDerivedValue(() => {
    const p = pose.get();
    return [{ translateY: p.lift * layout.scale }, { skewX: -p.lean }, { scaleX: 1 + p.squash * .6 }, { scaleY: 1 - p.squash }];
  });
  // The crescents and Crescent Storm, drawn in stage space from the attack clock; the storm falls on
  // the opponent standing in the visible canvas to her right.
  const view = { left: -layout.left / layout.scale, right: (width - layout.left) / layout.scale, top: -layout.top / layout.scale };
  const attack = useDerivedValue(() => createPicture(canvas => {
    canvas.save();
    canvas.translate(layout.left, layout.top);
    canvas.scale(layout.scale, layout.scale);
    drawNightbladeAttack(canvas, pose.get(), view);
    canvas.restore();
  }, Skia.XYWHRect(-width, -height, width * 3, height * 3)));
  return <Group>
    <Oval x={width / 2 - 82 * layout.scale} y={height - 8 * layout.scale}
      width={164 * layout.scale} height={5 * layout.scale} color="#050811" opacity={.67}>
      <BlurMask blur={3} style="normal" />
    </Oval>
    <Group origin={{ x: layout.left + stage.width / 2 * layout.scale, y: layout.top + stage.height * layout.scale }} transform={body}>
      {layers.length ? <PortraitAtlas fighter="shadow" image={image} frame={frame} pose={pose}
        index={layers.indexOf('head')} count={layers.length} neutral={NIGHTBLADE_ART.parts['head-neutral'].rect}
        blink={NIGHTBLADE_ART.parts['head-blink'].rect} /> : null}
      {effects && layers.includes('shell') ? <Circle cx={glintX} cy={glintY} r={3.4 * layout.scale} color="#FFD2CB" opacity={glint}>
        <BlurMask blur={2} style="normal" />
      </Circle> : null}
      {effects && layers.includes('shell') ? <Picture picture={attack} /> : null}
    </Group>
  </Group>;
}
