import { ColorMatrix, FilterMode, Group, ImageShader, MipmapMode, Vertices, useImage, type Transforms3d } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { useDerivedValue, type DerivedValue, type SharedValue } from 'react-native-reanimated';

import { humanFighters } from '../../assets/human-fighters';
import type { FighterId } from '../../game/types/fighter';
import type { HumanPose } from './combat/human-rig';
import { deformPaintedMesh, paintedPoint, swingLeg } from './combat/painted-mesh';
import { deformLobbyIdle } from './combat/lobby-idle';
import { paintedMeshFor } from './combat/painted-assets';
import { PaintedVaporization, type DefeatPaint } from './PaintedVaporization';

/** A faded copy of the body, drawn where the body was a moment ago. */
export type Ghost = { transform: DerivedValue<Transforms3d>; opacity: DerivedValue<number> };
type Combat = {
  mode?: 'combat'; pose: DerivedValue<HumanPose>; defeat?: DefeatPaint;
  /** The whole-body transform (travel, lift, tilt, squash), in rig space. */
  body?: DerivedValue<Transforms3d>;
  /** White hit flash, 0..1. */
  flash?: DerivedValue<number>;
  ghosts?: readonly Ghost[];
  /** The kicking leg's swing past the painting's own bend (radians); drawn as its own layer. */
  swing?: DerivedValue<number>;
  elbowTurn?: DerivedValue<number>;
};
type Props = { fighterId: FighterId; onLoad?: () => void } & (Combat | { mode: 'lobby'; clock: SharedValue<number> });

const SAMPLING = { filter: FilterMode.Linear, mipmap: MipmapMode.None };

export function HumanCombatArt(props: Props) {
  const { fighterId, onLoad } = props;
  const source = humanFighters[fighterId];
  const [error, setError] = useState<Error | null>(null);
  const image = useImage(source.source, setError);
  const mesh = useMemo(() => paintedMeshFor(fighterId), [fighterId]);
  const vertices = useDerivedValue(() => props.mode === 'lobby'
    ? deformLobbyIdle(mesh, fighterId, props.clock.get())
    : deformPaintedMesh(mesh, props.pose.get()));
  const flash = props.mode === 'lobby' ? undefined : props.flash;
  const swing = props.mode === 'lobby' ? undefined : props.swing;
  const sleeve = props.mode === 'lobby' ? undefined : props.elbowTurn && mesh.sleeve;
  // A finishing cue can arrive while this fighter is still kicking or striking back.
  // Keep the articulated layers until contact, then hand the whole painting to the KO shader.
  const defeat = props.mode === 'lobby' ? undefined : props.defeat;
  const fighting = useDerivedValue(() => defeat && defeat.motionEnabled && defeat.elapsed.get() < defeat.atMs ? 1 : 0);
  const dissolving = useDerivedValue(() => 1 - fighting.get());
  const elbow = useDerivedValue<Transforms3d>(() => {
    if (!sleeve || props.mode === 'lobby' || !props.elbowTurn) return [];
    const pivot = paintedPoint(mesh, props.pose.get(), 'frontForearm', sleeve.elbow);
    return [{ translateX: pivot.x }, { translateY: pivot.y }, { rotate: props.elbowTurn.get() },
      { translateX: -pivot.x }, { translateY: -pivot.y }];
  });
  // The kicking leg, turned about the hip past what the painting bends; on the painting when still.
  const leg = useDerivedValue(() => (swing || sleeve) && props.mode !== 'lobby'
    ? swingLeg(mesh, props.pose.get(), vertices.get(), swing?.get() ?? 0) : []);
  // Blend every colour toward white; alpha stays, so the silhouette keeps its edge.
  const whiten = useDerivedValue(() => {
    const f = flash ? flash.get() : 0;
    return [1 - f, 0, 0, 0, f, 0, 1 - f, 0, 0, f, 0, 0, 1 - f, 0, f, 0, 0, 0, 1, 0];
  });
  useEffect(() => { if (image) onLoad?.(); }, [image, onLoad]);
  if (error) throw error;
  if (!image) return null;
  if (props.mode === 'lobby') return <Vertices vertices={vertices} textures={mesh.textures} indices={mesh.indices} mode="triangles">
    <ImageShader image={image} tx="decal" ty="decal" sampling={SAMPLING} />
  </Vertices>;
  const layer = (at: DerivedValue<{ x: number; y: number }[]>, textures: typeof mesh.textures, indices: number[], flashed: boolean) =>
    <Vertices vertices={at} textures={textures} indices={indices} mode="triangles">
      <ImageShader image={image} tx="decal" ty="decal" sampling={SAMPLING} />
      {flashed ? <ColorMatrix matrix={whiten} /> : null}
    </Vertices>;
  // With a swing the front leg is its own layer, drawn over the body.
  const art = (flashed: boolean) => swing || sleeve ? <Group>
    {layer(vertices, mesh.textures, sleeve?.rest ?? mesh.body, flashed)}
    {layer(leg, mesh.leg.textures, mesh.leg.indices, flashed)}
    {sleeve ? <Group transform={elbow}>{layer(vertices, mesh.textures, sleeve.arm, flashed)}</Group> : null}
  </Group> : layer(vertices, mesh.textures, mesh.indices, flashed);
  const painted = defeat ? <Group>
    <Group opacity={fighting}>{art(Boolean(flash))}</Group>
    <Group opacity={dissolving}>
      <PaintedVaporization fighterId={fighterId} image={image} width={source.width} height={source.height} mesh={mesh} vertices={vertices} defeat={defeat} />
    </Group>
  </Group> : art(Boolean(flash));
  return <Group>
    {props.ghosts?.map((ghost, index) => <Group key={index} transform={ghost.transform} opacity={ghost.opacity}>
      {art(false)}
    </Group>)}
    {props.body ? <Group transform={props.body}>{painted}</Group> : painted}
  </Group>;
}
