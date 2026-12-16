import { ColorMatrix, FilterMode, Group, ImageShader, MipmapMode, Vertices, useImage, type Transforms3d } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { useDerivedValue, type DerivedValue, type SharedValue } from 'react-native-reanimated';

import { humanFighters } from '../../assets/human-fighters';
import type { FighterId } from '../../game/types/fighter';
import type { HumanPose } from './combat/human-rig';
import { buildStrikeMesh, strikeVertices, type StrikeFrame } from './combat/melee-rig';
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
  strike?: DerivedValue<StrikeFrame>;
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
  const vertices = useDerivedValue(() => {
    if (props.mode === 'lobby') return deformLobbyIdle(mesh, fighterId, props.clock.get());
    // A fully articulated strike only needs the bind points. Keep the original
    // deformation available to the KO shader and when blending back to idle.
    if (!props.defeat && props.strike?.get().melee?.weight === 1) return mesh.bind;
    return deformPaintedMesh(mesh, props.pose.get());
  });
  const flash = props.mode === 'lobby' ? undefined : props.flash;
  const strike = props.mode === 'lobby' ? undefined : props.strike;
  const layered = Boolean(strike);
  const layers = useMemo(() => layered ? buildStrikeMesh(fighterId, mesh) : null, [fighterId, mesh, layered]);
  const articulated = useDerivedValue(() => layers && strike
    ? strikeVertices(mesh, layers, strike.get(), vertices.get()) : []);
  // Preserve the existing lowered sleeve animation on signature-only exchanges.
  const sleeve = props.mode === 'lobby' || strike ? undefined : props.elbowTurn && mesh.sleeve;
  const elbow = useDerivedValue<Transforms3d>(() => {
    if (!sleeve || props.mode === 'lobby' || !props.elbowTurn) return [];
    const pivot = paintedPoint(mesh, props.pose.get(), 'frontForearm', sleeve.elbow);
    return [{ translateX: pivot.x }, { translateY: pivot.y }, { rotate: props.elbowTurn.get() },
      { translateX: -pivot.x }, { translateY: -pivot.y }];
  });
  const leg = useDerivedValue(() => sleeve && props.mode !== 'lobby'
    ? swingLeg(mesh, props.pose.get(), vertices.get(), 0) : []);
  // A finishing cue can arrive while this fighter is still kicking or striking back.
  // Keep the articulated layers until contact, then hand the whole painting to the KO shader.
  const defeat = props.mode === 'lobby' ? undefined : props.defeat;
  const fighting = useDerivedValue(() => defeat && defeat.motionEnabled && defeat.elapsed.get() < defeat.atMs ? 1 : 0);
  const dissolving = useDerivedValue(() => 1 - fighting.get());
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
  const art = (flashed: boolean) => {
    if (layers) return layer(articulated, layers.textures, layers.indices, flashed);
    if (!sleeve) return layer(vertices, mesh.textures, mesh.indices, flashed);
    return <Group>
      {layer(vertices, mesh.textures, sleeve.rest, flashed)}
      {layer(leg, mesh.leg.textures, mesh.leg.indices, flashed)}
      <Group transform={elbow}>{layer(vertices, mesh.textures, sleeve.arm, flashed)}</Group>
    </Group>;
  };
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
