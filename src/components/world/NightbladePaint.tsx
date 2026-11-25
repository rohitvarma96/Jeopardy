import { Atlas, BlurMask, Circle, FilterMode, Group, Oval, Skia, type SkData, type SkImage } from '@shopify/react-native-skia';
import { Platform } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import {
  NIGHTBLADE_ART, NIGHTBLADE_LAYERS, nightbladeContact, nightbladeLayout, nightbladePose, nightbladeSprite,
  type NightbladeLayer,
} from './nightblade-performance';

export const nightbladeAtlasSource = require('../../../assets/images/fighters/home/nightblade/atlas.png');
export const nightbladeRestSource = require('../../../assets/images/fighters/home/nightblade/rest.png');
const sampling = { filter: FilterMode.Linear };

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
  const frame = useDerivedValue(() => layers.map(layer => nightbladeSprite(layer, pose.get(), layout)));
  const sprites = useDerivedValue(() => frame.get().map(sprite => sprite.rect));
  const transforms = useDerivedValue(() => frame.get().map(({ scale, angle, x, y }) =>
    Skia.RSXform(scale * Math.cos(angle), scale * Math.sin(angle), x, y)));
  const glint = useDerivedValue(() => pose.get().glint);
  const glintX = useDerivedValue(() => layout.left + nightbladeContact(pose.get()).housing.x * layout.scale);
  const glintY = useDerivedValue(() => layout.top + nightbladeContact(pose.get()).housing.y * layout.scale);
  return <Group>
    <Oval x={width / 2 - 82 * layout.scale} y={height - 8 * layout.scale}
      width={164 * layout.scale} height={5 * layout.scale} color="#050811" opacity={.67}>
      <BlurMask blur={3} style="normal" />
    </Oval>
    {layers.length ? <Atlas image={image} sprites={sprites} transforms={transforms} sampling={sampling} /> : null}
    {effects && layers.includes('shell') ? <Circle cx={glintX} cy={glintY} r={3.4 * layout.scale} color="#FFD2CB" opacity={glint}>
      <BlurMask blur={2} style="normal" />
    </Circle> : null}
  </Group>;
}
