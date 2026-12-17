import {
  Atlas, FilterMode, Group, ImageShader, MipmapMode, Rect, Shader, Skia, type SkImage, type SkRuntimeEffect,
} from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import type { Expression } from './arena-expression';

type Crop = { x: number; y: number; width: number; height: number };
type Sprite = { rect: Crop; a: number; b: number; x: number; y: number };
type Frame = { get(): Sprite[] };
const sampling = { filter: FilterMode.Linear, mipmap: MipmapMode.None };

// Neutral crop coordinates: lid centre, half width, slope. Nightblade's other eye is behind her fringe.
const eyes = {
  arcane: [[70, 96, 15, .34], [113, 110, 11, .13]],
  shadow: [[98, 70, 14, -.18], [0, 0, 0, 0]],
  frost: [[72, 64, 13, .15], [105, 66, 10, -.1]],
  titan: [[67, 55, 12, .1], [96, 56, 8, -.1]],
  sylva: [[134, 83, 13, .16], [166, 87, 10, .02]],
  ember: [[96, 71, 13, .29], [127, 78, 10, .11]],
};

// Eye openings in the original painting (centre, half width, slope). Aim is the
// horizontal iris offset in each opening, in pixels. The far eye is foreshortened.
// Sage already meets the viewer's gaze in his neutral art.
const sight = {
  arcane: { near: [0, 0, 0, 0], far: [0, 0, 0, 0], aim: [0, 0], tint: [0, 0, 0] },
  shadow: { near: [101.5, 72.5, 8, -.17], far: [0, 0, 0, 0], aim: [1.15, 0], tint: [.42, .19, .18] },
  frost: { near: [73, 68.2, 10, .12], far: [105.5, 70, 6.8, -.15], aim: [-2, -1.45], tint: [.32, .45, .55] },
  titan: { near: [71, 56.5, 8, .1], far: [97, 58, 4.8, -.06], aim: [-1.9, -1.1], tint: [.42, .25, .14] },
  sylva: { near: [135, 83.5, 9.5, .2], far: [165.5, 86, 6.4, -.05], aim: [-1.85, -1.35], tint: [.35, .31, .16] },
  ember: { near: [96.5, 71.5, 9.3, .28], far: [128.5, 79.5, 6.3, .11], aim: [-1.55, -1.25], tint: [.56, .26, .12] },
};

// Keep the silhouette and collar on the neutral painting. Squeeze the eye opening under
// the lid, feathering in only the closed lashes from the blink drawing at contact.
const faceShader = `
uniform shader atlas;
uniform float2 base, closed;
uniform float4 leftEye, rightEye;
uniform float blink, focus, gaze, nod;
uniform float4 nearEye, farEye;
uniform float2 aim;
uniform float3 tint;

// Draw only inside the visible opening, beneath the original lashes. Sampling
// in deformed lid coordinates keeps the pupil covered as the eye closes.
half4 look(half4 face, float2 p, float4 opening, float offset, float shade) {
  if (opening.z == 0.) return face;
  float2 d = p - opening.xy;
  if (abs(d.x) > opening.z || abs(d.y) > 7.) return face;
  float2 uv = float2(d.x, d.y - d.x * opening.w) / opening.z;
  float aperture = length(uv * float2(1., 2.65));
  float coverage = 1. - smoothstep(.52, 1.1, aperture);
  float2 iris = (d - float2(offset, -.45)) / (opening.z * .49);
  float r = length(iris);
  float light = .39 + .49 * smoothstep(-.35, .32, uv.y);
  float3 white = float3(.94, .86, .81) * light;
  float3 pigment = tint * (.55 + .55 * smoothstep(-.5, .75, iris.y));
  pigment *= smoothstep(.28, .6, r) * (1. - smoothstep(.72, 1., r));
  float3 color = mix(float3(.055, .038, .055) + pigment, white, smoothstep(.74, 1.24, r));
  color += .54 * (1. - smoothstep(.02, .39, length(iris + float2(.28, .17))));
  return mix(face, half4(color * shade, 1.), coverage);
}

float3 eyelid(float2 p, float4 eye) {
  if (eye.z < 1.) return float3(0.);
  float2 d = p - eye.xy;
  d.y -= d.x * eye.w;
  float2 uv = d / eye.z;
  float region = 1. - smoothstep(.62, 1.14, length(uv * float2(.94, 1.55)));
  float iris = 1. - smoothstep(.2, .67, length(uv * float2(1., 1.75)));
  float brow = 1. - smoothstep(.2, 1., length((uv + float2(0., .69)) * float2(.85, 1.7)));
  float squeeze = (.26 * focus + .72 * blink) * region;
  float dx = -.15 * gaze * iris;
  float dy = (uv.y - .09) * squeeze - .13 * focus * brow - .09 * nod * iris;
  return float3(eye.z * float2(dx, dy + dx * eye.w), region);
}

half4 main(float2 p) {
  float3 eye = eyelid(p, leftEye) + eyelid(p, rightEye);
  float2 q = p + eye.xy;
  half4 face = atlas.eval(base + q);
  face = look(face, q, nearEye, aim.x, 1.);
  face = look(face, q, farEye, aim.y, .76);
  float contact = smoothstep(.32, .95, blink) * eye.z;
  if (contact <= 0.) return face;
  half4 lid = atlas.eval(closed + p);
  // Match the soft brushwork around Nightblade's visible eye.
  if (rightEye.z < 1.) {
    float2 offset = float2(.8, .6);
    lid = .4 * lid + .15 * (atlas.eval(closed + p + offset) + atlas.eval(closed + p - offset)
      + atlas.eval(closed + p + offset.yx * float2(1., -1.)) + atlas.eval(closed + p - offset.yx * float2(1., -1.)));
    lid.rgb *= half3(.95, .81, .83);
  }
  return mix(face, lid, contact);
}`;
let material: SkRuntimeEffect | null = null;

function Parts({ image, frame, start, end }: { image: SkImage; frame: Frame; start: number; end: number }) {
  const sprites = useDerivedValue(() => frame.get().slice(start, end).map(s => s.rect));
  const transforms = useDerivedValue(() => frame.get().slice(start, end).map(s => Skia.RSXform(s.a, s.b, s.x, s.y)));
  return <Atlas image={image} sprites={sprites} transforms={transforms} sampling={sampling} />;
}

type Props = {
  fighter: keyof typeof eyes; image: SkImage; frame: Frame; pose: Pick<SharedValue<{ expression: Expression }>, 'get'>;
  index: number; count: number; neutral: Crop; blink: Crop;
};

function Head({ fighter, image, frame, pose, index, neutral, blink }: Props) {
  const [leftEye, rightEye] = eyes[fighter];
  const { near: nearEye, far: farEye, aim, tint } = sight[fighter];
  const transform = useDerivedValue(() => {
    const { a, b, x, y } = frame.get()[index];
    return [{ translateX: x }, { translateY: y }, { rotate: Math.atan2(b, a) }, { scale: Math.hypot(a, b) }];
  });
  const uniforms = useDerivedValue(() => ({
    base: [neutral.x, neutral.y], closed: [blink.x, blink.y], leftEye, rightEye,
    nearEye, farEye, aim, tint, ...pose.get().expression,
  }));
  material ??= Skia.RuntimeEffect.Make(faceShader);
  if (!material) return <Parts image={image} frame={frame} start={index} end={index + 1} />;
  return <Group transform={transform}>
    <Rect x={0} y={0} width={neutral.width} height={neutral.height}>
      <Shader source={material} uniforms={uniforms}>
        <ImageShader image={image} tx="decal" ty="decal" sampling={sampling} />
      </Shader>
    </Rect>
  </Group>;
}

/** Draw the face between the original layers so hair, collar, hands and props still overlap correctly. */
export function PortraitAtlas(props: Props) {
  const { image, frame, index, count } = props;
  if (index < 0) return <Parts image={image} frame={frame} start={0} end={count} />;
  return <Group>
    {index > 0 && <Parts image={image} frame={frame} start={0} end={index} />}
    <Head {...props} />
    {index + 1 < count && <Parts image={image} frame={frame} start={index + 1} end={count} />}
  </Group>;
}
